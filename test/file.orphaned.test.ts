import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { removeOrphaned } from '../src/utils/file.orphan.js'

const config = {
  mangaStorage: '',
  novelStorage: '',
  documents: '',
  temp: '',
  kindlegen: '',
  mangaMaxWidth: 1280,
  mangaQuality: 80,
  novelFileSize: 200000,
}

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'txt2mobi-orphans-'))
  config.mangaStorage = join(root, 'manga [local]')
  config.novelStorage = join(root, 'novels')
  config.documents = join(root, 'documents')
  await Promise.all(
    [config.mangaStorage, config.novelStorage, config.documents].map((dir) =>
      mkdir(dir),
    ),
  )
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(root, { recursive: true, force: true })
})

describe('removeOrphaned', () => {
  it('按字面路径删除孤儿，并保留有源漫画、小说分卷及其阅读数据', async () => {
    await Promise.all([
      mkdir(join(config.mangaStorage, 'Series1')),
      writeFile(join(config.novelStorage, 'Novel-02.txt'), '正文'),
      writeFile(join(config.novelStorage, 'Markdown.MD'), '# 正文'),
      writeFile(join(config.documents, 'Series1.mobi'), ''),
      writeFile(join(config.documents, 'Series[1].mobi'), ''),
      writeFile(join(config.documents, 'Novel-02-01.mobi'), ''),
      writeFile(join(config.documents, 'Markdown-01.mobi'), ''),
      writeFile(join(config.documents, 'Novel-02.mobi'), ''),
      writeFile(join(config.documents, 'Novel-01.mobi'), ''),
      writeFile(join(config.documents, 'Other.epub'), ''),
      mkdir(join(config.documents, 'Series1.sdr')),
      mkdir(join(config.documents, 'Series[1].sdr')),
      mkdir(join(config.documents, 'Other.sdr')),
    ])

    await expect(removeOrphaned(config)).resolves.toBe(4)

    expect((await readdir(config.documents)).sort()).toEqual([
      'Markdown-01.mobi',
      'Novel-02-01.mobi',
      'Novel-02.mobi',
      'Other.epub',
      'Series1.mobi',
      'Series1.sdr',
    ])
  })

  it('源目录确实为空时仍会清理孤儿', async () => {
    await writeFile(join(config.documents, 'Missing.mobi'), '')
    await mkdir(join(config.documents, 'Missing.sdr'))

    await removeOrphaned(config)

    expect(await readdir(config.documents)).toEqual([])
  })

  it.each(['mangaStorage', 'novelStorage'] as const)(
    '%s 缺失时告警并保留 Kindle 文件',
    async (key) => {
      const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined)
      await rm(config[key], { recursive: true })
      await writeFile(join(config.documents, 'Book.mobi'), '')
      await mkdir(join(config.documents, 'Book.sdr'))

      await removeOrphaned(config)
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        `! 跳过清理，找不到源目录 '${config[key]}'`,
      )
      expect((await readdir(config.documents)).sort()).toEqual([
        'Book.mobi',
        'Book.sdr',
      ])
    },
  )

  it('源路径为普通文件时继续报告错误', async () => {
    await rm(config.mangaStorage, { recursive: true })
    await writeFile(config.mangaStorage, '')

    await expect(removeOrphaned(config)).rejects.toMatchObject({
      code: 'ENOTDIR',
      path: config.mangaStorage,
    })
  })
})
