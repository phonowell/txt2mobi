// 真实 fs 集成测试：txt -> html（不 mock fire-keeper）
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'
import { createBatchRunner } from '../src/utils/parallel.js'

import { splitText } from '../src/core/processor.text.js'

import type { Config } from '../src/core/config.js'

const htmlPath = ({
  volume,
}: Awaited<ReturnType<typeof splitText>>[number]) => {
  if (typeof volume === 'string') throw new Error(volume)
  return volume.path
}

let dir = ''

const config = async () => {
  dir = await mkdtemp(join(tmpdir(), 'txt2mobi-'))
  return {
    documents: dir,
    kindlegen: '/bin/kindlegen',
    mangaMaxWidth: 1280,
    mangaQuality: 80,
    mangaStorage: dir,
    novelFileSize: 100,
    novelStorage: dir,
    temp: dir,
  } satisfies Config
}

afterEach(async () => {
  if (dir) await rm(dir, { force: true, recursive: true })
})

describe('splitText 集成', () => {
  it('应生成含转义与模板包裹的 html 文件', async () => {
    const cfg = await config()
    const txtPath = join(dir, '小说.txt')
    await writeFile(
      txtPath,
      '第一章 <标题> & "引号"\n\n![封面](a.png)\n第二行 $$',
      'utf-8',
    )

    const volumes = await splitText(
      cfg,
      txtPath,
      new Map(),
      createBatchRunner(),
    )

    expect(volumes.map(htmlPath)[0]).toBe(join(dir, '小说-01.html'))
    const html = await readFile(join(dir, '小说-01.html'), 'utf-8')
    expect(html).toContain('lang="zh-cmn-Hans"')
    expect(html).toContain('<p>第一章 &lt;标题&gt; &amp; &quot;引号&quot;</p>')
    expect(html).toContain('<p>第二行 $$</p>')
    expect(html).toContain('<p>![封面](a.png)</p>')
  })

  it('TXT 中的图片标记按原文保留', async () => {
    const cfg = await config()
    const txtPath = join(dir, '空.txt')
    await writeFile(txtPath, '![封面](a.png)', 'utf-8')

    const [result] = await splitText(
      cfg,
      txtPath,
      new Map(),
      createBatchRunner(),
    )

    expect(result?.volume).toBeDefined()
    expect(await readFile(join(dir, '空-01.html'), 'utf8')).toContain(
      '![封面](a.png)',
    )
  })
})

it('TXT 按行分卷，保留顺序和两位卷号', async () => {
  const cfg = await config()
  const source = join(dir, '小说.txt')
  await writeFile(source, 'a\r\nb\nc')
  const volumes = await splitText(
    { ...cfg, novelFileSize: 2 },
    source,
    new Map(),
    createBatchRunner(),
  )
  expect(volumes.map(htmlPath)).toEqual(
    ['01', '02', '03'].map((n) => join(dir, `小说-${n}.html`)),
  )
  for (const [index, volume] of volumes.entries()) {
    expect(await readFile(htmlPath(volume), 'utf8')).toContain(
      `<p>${'abc'[index]}</p>`,
    )
  }
})

it('空小说无法分卷', async () => {
  const cfg = await config()
  const source = join(dir, '空.txt')
  await writeFile(source, '')
  await expect(
    splitText(cfg, source, new Map(), createBatchRunner()),
  ).rejects.toThrow('found no content')
})

it('Markdown 按完整块分卷，并保留引用链接与本地插图', async () => {
  const cfg = await config()
  const source = join(cfg.novelStorage, '小说.MD')
  const markdown = [
    '# 第一章',
    '',
    '**加粗**与[引用][ref]',
    '',
    '- 第一项',
    '- 第二项',
    '',
    '```txt',
    '第一行',
    '第二行',
    '```',
    '',
    '![封面](cover.png)',
    '',
    '[ref]: https://example.org/',
  ].join('\n')
  await writeFile(source, markdown)
  await writeFile(join(cfg.novelStorage, 'cover.png'), 'image')

  const volumes = await splitText(
    { ...cfg, novelFileSize: 18 },
    source,
    new Map(),
    createBatchRunner(),
  )
  const html = await Promise.all(
    volumes.map((v) => readFile(htmlPath(v), 'utf8')),
  )
  expect(volumes.map(htmlPath)[0]).toBe(join(cfg.temp, '小说-01.html'))
  expect(html.length).toBeGreaterThan(1)
  expect(html.join('')).toContain('<h1>第一章</h1>')
  expect(html.join('')).toContain(
    '<strong>加粗</strong>与<a href="https://example.org/">引用</a>',
  )
  expect(
    html.some((volume) => volume.includes('<li>第一项</li>\n<li>第二项</li>')),
  ).toBe(true)
  expect(
    html.some((volume) => volume.includes('第一行\n第二行\n</code>')),
  ).toBe(true)
  expect(html.join('')).toContain('src="data:image/png;base64,aW1hZ2U="')
})
