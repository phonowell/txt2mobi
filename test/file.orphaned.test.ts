import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { digest } from '../src/utils/manifest.js'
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

const writeManifestFixture = (
  directory: string,
  entries: Map<string, { input: string; output: string }>,
) =>
  writeFile(
    join(directory, '.txt2mobi.json'),
    JSON.stringify(Object.fromEntries(entries)),
  )

const empty = { volumes: new Set<string>(), novels: new Set<string>() }

describe('removeOrphaned', () => {
  it('空源只清理清单中内容未变的 MOBI，保留所有阅读数据和外部书籍', async () => {
    const record = { input: digest('source'), output: digest('ours') }
    await writeManifestFixture(
      config.documents,
      new Map([
        ['Series[1]', record],
        ['Changed', record],
      ]),
    )
    for (const name of [
      'Series[1].mobi',
      'Other.epub',
      'Other.azw3',
      'Outside.mobi',
    ])
      await writeFile(join(config.documents, name), 'ours')
    await writeFile(join(config.documents, 'Changed.mobi'), 'external')
    for (const name of ['Series[1].sdr', 'Other.sdr', 'Unknown.sdr'])
      await mkdir(join(config.documents, name))
    vi.spyOn(console, 'warn').mockReturnValue(undefined)
    await expect(removeOrphaned(config, empty)).resolves.toBe(1)
    expect((await readdir(config.documents)).sort()).toEqual([
      '.txt2mobi.json',
      'Changed.mobi',
      'Other.azw3',
      'Other.epub',
      'Other.sdr',
      'Outside.mobi',
      'Series[1].sdr',
      'Unknown.sdr',
    ])
  })

  it('漫画链接暂时失效时保留完整同名的受管 MOBI', async () => {
    await symlink(
      join(root, 'offline'),
      join(config.mangaStorage, 'Vol.1'),
      'junction',
    )
    await writeFile(join(config.documents, 'Vol.1.mobi'), 'ours')
    await writeManifestFixture(
      config.documents,
      new Map([['Vol.1', { input: digest('source'), output: digest('ours') }]]),
    )
    expect(await removeOrphaned(config, empty)).toBe(0)
    expect(await readdir(config.documents)).toContain('Vol.1.mobi')
  })

  it.each(['txt', 'MD'])(
    '失效的 %s 链接保护同名分卷，恢复后可正常缩卷',
    async (ext) => {
      const target = join(root, 'offline')
      await symlink(target, join(config.novelStorage, 'Vol.1.' + ext), 'file')
      const names = ['Vol.1-01', 'Vol.1-100', 'Vol.10-01']
      await writeManifestFixture(
        config.documents,
        new Map(
          names.map((name) => [
            name,
            { input: digest('source'), output: digest('ours') },
          ]),
        ),
      )
      for (const name of names)
        await writeFile(join(config.documents, name + '.mobi'), 'ours')
      expect(await removeOrphaned(config, empty)).toBe(1)
      expect((await readdir(config.documents)).sort()).toEqual([
        '.txt2mobi.json',
        'Vol.1-01.mobi',
        'Vol.1-100.mobi',
      ])
      const processed = {
        volumes: new Set(['vol.1-01']),
        novels: new Set([join(config.novelStorage, 'Vol.1.' + ext)]),
      }
      await mkdir(target)
      expect(await removeOrphaned(config, processed)).toBe(0)
      await rm(target, { recursive: true })
      await writeFile(target, 'a')
      expect(await removeOrphaned(config, empty)).toBe(0)
      expect(await removeOrphaned(config, processed)).toBe(1)
      expect(await readdir(config.documents)).toContain('Vol.1-01.mobi')
    },
  )

  it.each(['mangaStorage', 'novelStorage'] as const)(
    '%s 缺失时告警并保留 Kindle 文件',
    async (key) => {
      const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined)
      await rm(config[key], { recursive: true })
      await writeFile(join(config.documents, 'Book.mobi'), '')
      await mkdir(join(config.documents, 'Book.sdr'))

      await removeOrphaned(config, empty)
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

    await expect(removeOrphaned(config, empty)).rejects.toMatchObject({
      code: 'ENOTDIR',
      path: config.mangaStorage,
    })
  })
})

it('清理前新出现的普通小说仍保护未分卷的旧书，设备链接不跟随', async () => {
  const original = join(root, 'external')
  await writeFile(original, 'ours')
  await writeFile(join(config.novelStorage, 'Book.txt'), 'new')
  await writeFile(join(config.documents, 'Book-01.mobi'), 'ours')
  await symlink(original, join(config.documents, 'Link.mobi'), 'file')
  const record = { input: digest('abc'), output: digest('ours') }
  await writeManifestFixture(
    config.documents,
    new Map([
      ['Book-01', record],
      ['Link', record],
    ]),
  )
  expect(await removeOrphaned(config, empty)).toBe(0)
  expect(await readdir(config.documents)).toEqual(
    expect.arrayContaining(['Book-01.mobi', 'Link.mobi']),
  )
})
