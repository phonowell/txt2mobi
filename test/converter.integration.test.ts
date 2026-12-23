import { EventEmitter } from 'node:events'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Jimp } from 'jimp'
import { removeOrphaned } from '../src/utils/file.orphan.js'
import { convertBooks } from '../src/core/converter.js'

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }))
vi.mock('node:child_process', () => ({ spawn }))

let root: string
const config = {
  kindlegen: '',
  documents: '',
  temp: '',
  mangaStorage: '',
  novelStorage: '',
  mangaMaxWidth: 1280,
  mangaQuality: 80,
  novelFileSize: 4,
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'txt2mobi-convert-'))
  config.kindlegen = join(root, 'kindlegen binary')
  config.documents = join(root, 'documents')
  config.temp = join(root, 'temp')
  config.mangaStorage = join(root, 'manga')
  config.novelStorage = join(root, 'novels')
  await Promise.all(
    [
      config.documents,
      config.temp,
      config.mangaStorage,
      config.novelStorage,
    ].map((path) => mkdir(path)),
  )
  spawn.mockReset()
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const simulateKindlegen = () => {
  spawn.mockImplementation((_executable: string, [htmlPath]: [string]) => {
    const child = new EventEmitter()
    void readFile(htmlPath, 'utf8')
      .then((html) => writeFile(htmlPath.replace(/\.html$/, '.mobi'), html))
      .then(
        () => child.emit('close', 0),
        (error: unknown) => child.emit('error', error),
      )
    return child
  })
}

describe('convertBooks', () => {
  it('清理前缀后漫画目录仍可扫描', async () => {
    await mkdir(join(config.mangaStorage, '[番外].Vol'))
    await mkdir(join(config.mangaStorage, 'Vol'))
    await expect(convertBooks(config)).resolves.toMatchObject({
      empty: 2,
      errors: [],
    })
    expect((await readdir(config.mangaStorage)).sort()).toEqual([
      'Vol',
      'Vol 2',
    ])
  })

  it('漫画按字面路径扫描，保留带点书名和旧版阅读记录', async () => {
    config.mangaStorage = join(root, 'manga [A]')
    const neighbor = join(root, 'manga A')
    const book = join(config.mangaStorage, 'Vol.1[extra]')
    await mkdir(book, { recursive: true })
    await mkdir(join(neighbor, 'Other[extra]'), { recursive: true })
    await mkdir(join(book, 'folder.jpg'))
    await writeFile(
      join(book, '1.PnG'),
      await new Jimp({ width: 10, height: 20, color: 0xffffffff }).getBuffer(
        'image/png',
      ),
    )
    await writeFile(join(config.documents, 'Vol.mobi'), 'legacy')
    await mkdir(join(config.documents, 'Vol.sdr'))
    await mkdir(join(config.documents, 'Vol.1.sdr'))
    simulateKindlegen()
    await expect(convertBooks(config)).resolves.toMatchObject({
      synced: 1,
      errors: [],
    })
    expect(await readdir(neighbor)).toEqual(['Other[extra]'])
    expect(await readdir(config.mangaStorage)).toEqual(['Vol.1'])
    expect(
      await readFile(join(config.documents, 'Vol.1.mobi'), 'utf8'),
    ).toContain('data:image/jpeg;base64,')
    await expect(removeOrphaned(config)).resolves.toBe(0)
    await expect(convertBooks(config)).resolves.toMatchObject({
      existing: 1,
      synced: 0,
      errors: [],
    })
  })

  it('按字面路径扫描并读取带方括号的小说目录', async () => {
    config.novelStorage = join(root, 'novel [A]')
    const neighbor = join(root, 'novel A')
    await Promise.all([mkdir(config.novelStorage), mkdir(neighbor)])
    await writeFile(join(config.novelStorage, 'Book.md'), '# 正确内容')
    await writeFile(join(neighbor, 'Book.md'), '# 相邻目录')

    simulateKindlegen()

    await expect(convertBooks(config)).resolves.toMatchObject({
      synced: 1,
      errors: [],
    })
    expect(
      await readFile(join(config.documents, 'Book-01.mobi'), 'utf8'),
    ).toContain('<h1>正确内容</h1>')
  })

  it('同名 TXT 和 Markdown 的全部分卷都跳过，避免混合两本书', async () => {
    await writeFile(join(config.novelStorage, 'Same.txt'), 'abc')
    await writeFile(join(config.novelStorage, 'Same.md'), '# One\n\n# Two')

    await expect(convertBooks(config)).resolves.toMatchObject({
      synced: 0,
      errors: [
        expect.objectContaining({
          message: expect.stringMatching(/duplicate MOBI name 'Same-01\.mobi'/),
        }),
      ],
    })
    expect(spawn).not.toHaveBeenCalled()
    expect(await readdir(config.documents)).toEqual([])
  })

  it('重试只转换失败的分卷，保留已同步文件并覆盖空产物', async () => {
    await writeFile(join(config.novelStorage, 'Story $USD.txt'), 'abc\ndef')
    const first = join(config.documents, 'Story $USD-01.mobi')
    const second = join(config.documents, 'Story $USD-02.mobi')
    await writeFile(second, '')
    let failSecond = true
    spawn.mockImplementation(
      (_executable: string, [htmlPath]: [string, string, string]) => {
        const child = new EventEmitter()
        const output = htmlPath.replace(/\.html$/, '.mobi')
        void writeFile(
          output,
          failSecond && htmlPath.endsWith('02.html') ? 'partial' : 'complete',
        ).then(
          () =>
            child.emit(
              'close',
              failSecond && htmlPath.endsWith('02.html') ? 2 : 1,
            ),
          (error: unknown) => child.emit('error', error),
        )
        return child
      },
    )

    await expect(convertBooks(config)).resolves.toMatchObject({
      synced: 1,
      existing: 0,
      errors: [
        expect.objectContaining({
          message: expect.stringContaining('(exit 2)'),
        }),
      ],
    })
    expect(await readFile(first, 'utf8')).toBe('complete')
    expect(await readFile(second, 'utf8')).toBe('')
    expect((await readdir(config.documents)).sort()).toEqual([
      'Story $USD-01.mobi',
      'Story $USD-02.mobi',
    ])

    await writeFile(first, 'already synced')
    const previousHtml = join(config.temp, 'Story $USD-01.html')
    await rm(previousHtml)
    failSecond = false
    spawn.mockClear()
    await expect(convertBooks(config)).resolves.toEqual({
      synced: 1,
      existing: 1,
      empty: 0,
      errors: [],
    })

    expect(spawn).toHaveBeenCalledExactlyOnceWith(
      config.kindlegen,
      [join(config.temp, 'Story $USD-02.html'), '-c1', '-dont_append_source'],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    )
    expect(await readdir(config.temp)).not.toContain('Story $USD-01.html')
    expect(await readFile(first, 'utf8')).toBe('already synced')
    expect(await readFile(second, 'utf8')).toBe('complete')
  })

  it('报告同名漫画与分卷，继续处理其他有效来源', async () => {
    const manga = join(config.mangaStorage, 'Story-01')
    const novel = join(config.novelStorage, 'story.txt')
    await mkdir(manga)
    await writeFile(novel, 'abc')
    await writeFile(join(config.novelStorage, 'Broken.txt'), '')
    await writeFile(join(config.novelStorage, 'Other.txt'), 'abc')
    await writeFile(join(config.documents, 'Story-01.mobi'), 'existing')

    spawn.mockImplementation((_executable: string, [htmlPath]: [string]) => {
      const child = new EventEmitter()
      void writeFile(htmlPath.replace(/\.html$/, '.mobi'), 'complete').then(
        () => child.emit('close', 0),
        (error: unknown) => child.emit('error', error),
      )
      return child
    })

    await expect(convertBooks(config)).resolves.toMatchObject({
      synced: 1,
      errors: [
        expect.objectContaining({
          message: expect.stringContaining('found no content'),
        }),
        expect.objectContaining({
          message: expect.stringMatching(
            /duplicate MOBI name 'story-01\.mobi'.*Story-01.*story\.txt/,
          ),
        }),
      ],
    })
    expect(spawn).toHaveBeenCalledTimes(1)
    expect(
      await readFile(join(config.documents, 'Other-01.mobi'), 'utf8'),
    ).toBe('complete')
    expect(
      await readFile(join(config.documents, 'Story-01.mobi'), 'utf8'),
    ).toBe('existing')
  })
})
