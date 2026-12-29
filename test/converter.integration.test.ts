import { EventEmitter } from 'node:events'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  readlink,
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
    await expect(
      removeOrphaned(config, {
        volumes: new Set(['vol.1']),
        novels: new Set(),
      }),
    ).resolves.toBe(0)
    expect(await readFile(join(config.documents, 'Vol.mobi'), 'utf8')).toBe(
      'legacy',
    )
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
      '.txt2mobi.json',
      'Story $USD-01.mobi',
      'Story $USD-02.mobi',
    ])

    await writeFile(first, 'already synced')
    const previousHtml = join(config.temp, 'Story $USD-01.html')
    await rm(previousHtml)
    failSecond = false
    spawn.mockClear()
    await expect(convertBooks(config)).resolves.toMatchObject({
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

it('仅更新改变的分卷，缩卷时保留阅读记录', async () => {
  simulateKindlegen()
  const source = join(config.novelStorage, 'Book.txt')
  await writeFile(source, 'abc\ndef')
  expect((await convertBooks(config)).synced).toBe(2)
  await mkdir(join(config.documents, 'Book-02.sdr'))
  await writeFile(source, 'abc\nxyz')
  expect(await convertBooks(config)).toMatchObject({
    synced: 1,
    existing: 1,
    errors: [],
  })
  expect(
    await readFile(join(config.documents, 'Book-02.mobi'), 'utf8'),
  ).toContain('xyz')
  await writeFile(source, 'abc')
  await mkdir(join(config.mangaStorage, 'Book-02.extra'))
  const result = await convertBooks(config)
  expect(result.errors).toEqual([])
  expect(await removeOrphaned(config, result.expected)).toBe(1)
  expect((await readdir(config.documents)).sort()).toEqual([
    '.txt2mobi.json',
    'Book-01.mobi',
    'Book-02.sdr',
  ])
})

it('拒绝覆盖同名外部文件', async () => {
  simulateKindlegen()
  await writeFile(join(config.novelStorage, 'Book.txt'), 'abc')
  const target = join(config.documents, 'Book-01.mobi')
  await writeFile(target, 'external')
  expect((await convertBooks(config)).errors[0]).toMatchObject({
    message: expect.stringContaining('未受管理'),
  })
  expect(await readFile(target, 'utf8')).toBe('external')
})

it('漫画图片与 Markdown 插图同名换图也会同步', async () => {
  simulateKindlegen()
  const comic = join(config.mangaStorage, 'Comic')
  await mkdir(comic)
  await writeFile(join(config.novelStorage, 'Book.md'), '![cover](cover.png)')
  for (const color of [0xffffffff, 0x000000ff]) {
    const page = await new Jimp({ width: 10, height: 20, color }).getBuffer(
      'image/png',
    )
    await writeFile(join(comic, '1.png'), page)
    await writeFile(join(config.novelStorage, 'cover.png'), page)
    expect(await convertBooks(config)).toMatchObject({ synced: 2, errors: [] })
  }
  expect(await convertBooks(config)).toMatchObject({
    existing: 2,
    synced: 0,
    errors: [],
  })
})

it('设备上的书被替换后拒绝更新', async () => {
  simulateKindlegen()
  const source = join(config.novelStorage, 'Book.txt')
  await writeFile(source, 'abc')
  expect((await convertBooks(config)).synced).toBe(1)
  const target = join(config.documents, 'Book-01.mobi')
  await writeFile(target, 'external')
  await writeFile(source, 'xyz')
  expect((await convertBooks(config)).errors[0]).toMatchObject({
    message: expect.stringContaining('设备文件已被修改'),
  })
  expect(await readFile(target, 'utf8')).toBe('external')
})

it('空白分卷不保留旧正文，后续卷号不变', async () => {
  simulateKindlegen()
  const book = join(config.novelStorage, 'Story.txt')
  await writeFile(book, 'abc\nold\nxyz')
  expect((await convertBooks(config)).synced).toBe(3)
  await writeFile(book, 'abc\n   \nxyz')
  const result = await convertBooks(config)
  expect(result).toMatchObject({ existing: 2, empty: 1, errors: [] })
  expect(await removeOrphaned(config, result.expected)).toBe(1)
  expect(await readdir(config.documents)).not.toContain('Story-02.mobi')
  expect(
    await readFile(join(config.documents, 'Story-03.mobi'), 'utf8'),
  ).toContain('xyz')
})

it('离线小说禁止同名漫画覆盖，其他书继续同步', async () => {
  simulateKindlegen()
  const source = join(config.novelStorage, 'Story.txt')
  const target = join(root, 'online')
  await writeFile(target, 'abc\nold')
  await symlink(target, source, 'file')
  expect((await convertBooks(config)).synced).toBe(2)
  await rm(target)
  const manga = join(config.mangaStorage, 'Story-02')
  await mkdir(manga)
  await writeFile(
    join(manga, '1.png'),
    await new Jimp({ width: 2, height: 2 }).getBuffer('image/png'),
  )
  await writeFile(join(config.novelStorage, 'Other.txt'), 'abc')
  const result = await convertBooks(config)
  expect(
    await readFile(join(config.documents, 'Story-02.mobi'), 'utf8'),
  ).toContain('old')
  expect(result).toMatchObject({
    synced: 1,
    errors: [
      expect.objectContaining({
        message: expect.stringContaining('Story-02.mobi'),
      }),
    ],
  })
})

it('离线漫画阻止同名小说的全部分卷写入', async () => {
  simulateKindlegen()
  await symlink(
    join(root, 'offline'),
    join(config.mangaStorage, 'story-02'),
    'junction',
  )
  await writeFile(join(config.novelStorage, 'Story.txt'), 'abc\ndef')
  expect(await convertBooks(config)).toMatchObject({
    synced: 0,
    errors: [expect.any(Error)],
  })
  expect(spawn).not.toHaveBeenCalled()
})

it('规范化名称时不替换失效链接', async () => {
  simulateKindlegen()
  const target = join(root, 'offline')
  const link = join(config.novelStorage, 'Book.txt')
  await symlink(target, link, 'file')
  await writeFile(join(config.novelStorage, '[1]Book.txt'), 'abc')
  expect((await convertBooks(config)).errors).toEqual([])
  expect(await readlink(link)).toBe(target)
  expect(await readdir(config.novelStorage)).toContain('Book 2.txt')
})

it('多本漫画共享五个图片处理名额', async () => {
  simulateKindlegen()
  const page = await new Jimp({ width: 2, height: 2 }).getBuffer('image/png')
  for (const name of ['A', 'B', 'C']) {
    const book = join(config.mangaStorage, name)
    await mkdir(book)
    for (let i = 0; i < 5; i++) await writeFile(join(book, i + '.png'), page)
  }
  let active = 0,
    peak = 0
  const read = Jimp.read.bind(Jimp)
  const spy = vi.spyOn(Jimp, 'read').mockImplementation(async (...args) => {
    peak = Math.max(peak, ++active)
    await new Promise((resolve) => setTimeout(resolve, 20))
    active--
    return read(...args)
  })
  try {
    expect(await convertBooks(config)).toMatchObject({ synced: 3, errors: [] })
    expect(peak).toBe(5)
  } finally {
    spy.mockRestore()
  }
})

it('首卷空白时按实际处理的小说清理，离线后链接消失仍保护本轮旧卷', async () => {
  simulateKindlegen()
  const target = join(root, 'online')
  const link = join(config.novelStorage, 'Book.txt')
  await symlink(target, link, 'file')
  await writeFile(target, 'old\nabc')
  expect((await convertBooks(config)).synced).toBe(2)
  await writeFile(target, '   \nabc')
  const updated = await convertBooks(config)
  expect(updated.errors).toEqual([])
  expect(await removeOrphaned(config, updated.expected)).toBe(1)
  await rm(target)
  const offline = await convertBooks(config)
  expect(offline.errors).toEqual([])
  await rm(link)
  expect(await removeOrphaned(config, offline.expected)).toBe(0)
  expect(await readdir(config.documents)).toContain('Book-02.mobi')
})

it('分卷失败的小说仍占用旧卷，阻止同名 Markdown 混书', async () => {
  simulateKindlegen()
  const txt = join(config.novelStorage, 'A.txt')
  await writeFile(txt, 'abc\ndef')
  expect((await convertBooks(config)).synced).toBe(2)
  await writeFile(txt, '')
  await writeFile(join(config.novelStorage, 'A.md'), '# New\n\n# More')
  await writeFile(join(config.novelStorage, 'Other.txt'), 'xyz')
  const result = await convertBooks(config)
  expect(result.synced).toBe(1)
  expect(result.errors).toContainEqual(
    expect.objectContaining({
      message: expect.stringContaining('duplicate MOBI name'),
    }),
  )
  for (const [n, text] of [
    ['01', 'abc'],
    ['02', 'def'],
  ])
    expect(
      await readFile(join(config.documents, 'A-' + n + '.mobi'), 'utf8'),
    ).toContain(text)
  expect(await readdir(config.documents)).toContain('Other-01.mobi')
})

it.each(['novelStorage', 'mangaStorage'] as const)(
  '缺失 %s 时不允许另一来源接管旧卷',
  async (key) => {
    simulateKindlegen()
    const txt = join(config.novelStorage, 'A.txt')
    const manga = join(config.mangaStorage, 'A-01')
    const createManga = async () => {
      await mkdir(manga)
      await writeFile(
        join(manga, '1.png'),
        await new Jimp({ width: 2, height: 2 }).getBuffer('image/png'),
      )
    }
    if (key === 'novelStorage') await writeFile(txt, 'abc')
    else await createManga()
    expect((await convertBooks(config)).synced).toBe(1)
    const file = join(config.documents, 'A-01.mobi')
    const before = await readFile(file)
    await rename(config[key], join(root, 'offline'))
    if (key === 'novelStorage') await createManga()
    else await writeFile(txt, 'abc')
    spawn.mockClear()
    await expect(convertBooks(config)).rejects.toMatchObject({
      code: 'ENOENT',
      path: config[key],
    })
    expect(spawn).not.toHaveBeenCalled()
    expect(await readFile(file)).toEqual(before)
  },
)

it('只改大小写复用原卷和清单，更新时仍校验设备内容', async () => {
  simulateKindlegen()
  const old = join(config.novelStorage, 'Book.txt')
  const next = join(config.novelStorage, 'book.txt')
  await writeFile(old, 'abc')
  expect((await convertBooks(config)).synced).toBe(1)
  await rename(old, next)
  expect(await convertBooks(config)).toMatchObject({
    existing: 1,
    synced: 0,
    errors: [],
  })
  await writeFile(next, 'xyz')
  const result = await convertBooks(config)
  expect(result).toMatchObject({ synced: 1, errors: [] })
  expect(await removeOrphaned(config, result.expected)).toBe(0)
  const file = join(config.documents, 'Book-01.mobi')
  expect(await readFile(file, 'utf8')).toContain('xyz')
  expect((await readdir(config.documents)).sort()).toEqual([
    '.txt2mobi.json',
    'Book-01.mobi',
  ])
  await writeFile(file, 'external')
  await writeFile(next, 'new')
  expect((await convertBooks(config)).errors[0]).toMatchObject({
    message: expect.stringContaining('设备文件已被修改'),
  })
  expect(await readFile(file, 'utf8')).toBe('external')
})

it.each([['Book-01', 'book-01'], ['../Book-01']])(
  '拒绝名称有歧义或含路径的清单 %s',
  async (...names) => {
    const path = join(config.documents, '.txt2mobi.json')
    const data = JSON.stringify(
      Object.fromEntries(
        names.map((name) => [name, { input: 'a', output: 'b' }]),
      ),
    )
    await writeFile(path, data)
    await expect(convertBooks(config)).rejects.toThrow('同步清单名称无效或重复')
    expect(await readFile(path, 'utf8')).toBe(data)
    expect(spawn).not.toHaveBeenCalled()
  },
)

it('漫画单页链接失效时保留整本与清单，恢复后可继续增量同步', async () => {
  simulateKindlegen()
  const book = join(config.mangaStorage, 'Comic')
  await mkdir(book)
  const target = join(root, 'page.png')
  const link = join(book, '2.PNG')
  const page = await new Jimp({ width: 2, height: 3 }).getBuffer('image/png')
  await writeFile(join(book, '1.png'), page)
  await writeFile(target, page)
  await symlink(target, link, 'file')
  expect((await convertBooks(config)).synced).toBe(1)
  const mobi = join(config.documents, 'Comic.mobi')
  const manifest = join(config.documents, '.txt2mobi.json')
  const original = await readFile(mobi)
  const records = await readFile(manifest)
  await rm(target)
  spawn.mockClear()
  expect(await convertBooks(config)).toMatchObject({
    synced: 0,
    errors: [
      expect.objectContaining({ message: expect.stringContaining(link) }),
    ],
  })
  expect(spawn).not.toHaveBeenCalled()
  expect(await readFile(mobi)).toEqual(original)
  expect(await readFile(manifest)).toEqual(records)
  await mkdir(target)
  expect(await convertBooks(config)).toMatchObject({
    synced: 0,
    errors: [
      expect.objectContaining({ message: expect.stringContaining(link) }),
    ],
  })
  await rm(target, { recursive: true })
  await writeFile(target, page)
  expect(await convertBooks(config)).toMatchObject({ existing: 1, errors: [] })
  await rm(link)
  expect(await convertBooks(config)).toMatchObject({ synced: 1, errors: [] })
})

it('漫画首轮仅有失效图片链接时报告错误，其他书仍可同步', async () => {
  simulateKindlegen()
  const book = join(config.mangaStorage, 'Album')
  await mkdir(book)
  const link = join(book, '1.jpeg')
  await symlink(join(root, 'missing'), link, 'file')
  await writeFile(join(config.novelStorage, 'Other.txt'), 'abc')
  expect(await convertBooks(config)).toMatchObject({
    synced: 1,
    empty: 0,
    errors: [
      expect.objectContaining({ message: expect.stringContaining(link) }),
    ],
  })
  expect(await readdir(config.documents)).not.toContain('Album.mobi')
})

it.skipIf(process.platform === 'win32')(
  '去除保留字符后一次规范化书名，重跑不换卷',
  async () => {
    simulateKindlegen()
    await writeFile(join(config.novelStorage, 'Alpha | Beta.txt'), 'abc')
    await mkdir(join(config.mangaStorage, 'Vol | 1'))
    expect((await convertBooks(config)).synced).toBe(1)
    expect(await readdir(config.novelStorage)).toEqual(['Alpha Beta.txt'])
    expect(await readdir(config.mangaStorage)).toEqual(['Vol 1'])
    const second = await convertBooks(config)
    expect(second).toMatchObject({ synced: 0, existing: 1, errors: [] })
    expect(await removeOrphaned(config, second.expected)).toBe(0)
    expect(spawn).toHaveBeenCalledTimes(1)
  },
)

it.skipIf(process.platform === 'win32')(
  '反斜杠按文件名字符处理，规范化后避开同名原件',
  async () => {
    simulateKindlegen()
    const original = join(config.novelStorage, 'A B.txt')
    await writeFile(original, 'abc')
    await writeFile(join(config.novelStorage, 'A \\ B.txt'), 'xyz')
    expect(await convertBooks(config)).toMatchObject({ synced: 2, errors: [] })
    expect(await readFile(original, 'utf8')).toBe('abc')
    expect(await readFile(join(config.novelStorage, 'A B 2.txt'), 'utf8')).toBe(
      'xyz',
    )
    expect(await convertBooks(config)).toMatchObject({
      existing: 2,
      errors: [],
    })
  },
)
