import { beforeEach, describe, expect, it, vi } from 'vitest'

const glob = vi.fn()
const isExist = vi.fn()
const rename = vi.fn()

vi.mock('fire-keeper', () => ({
  glob,
  getBasename: (p: string) =>
    p
      .split('/')
      .pop()
      ?.replace(/\.[^.]+$/, '') ?? '',
  getDirname: (p: string) => p.split('/').slice(0, -1).join('/'),
  getExtname: (p: string) => p.match(/\.[^.]+$/)?.[0] ?? '',
  isExist,
  rename,
}))

vi.mock('../src/utils/novel.js', () => ({ listNovelFiles: glob }))
const fileUtils = await import('../src/utils/file.clean.js')
beforeEach(() => {
  vi.clearAllMocks()
  glob.mockResolvedValue([])
  isExist.mockResolvedValue(false)
})

const mockConfig = {
  mangaStorage: '/mock/manga',
  novelStorage: '/mock/novel',
  documents: '/mock/documents',
  temp: '/mock/temp',
  kindlegen: '/mock/kindlegen',
  mangaMaxWidth: 1280,
  mangaQuality: 80,
  novelFileSize: 200000,
}

describe('file utils - cleanMangaNames', () => {
  it('should rename directories with dirty names', async () => {
    glob.mockResolvedValue(['/mock/manga/dirty[1]', '/mock/manga/clean'])
    await fileUtils.cleanMangaNames(mockConfig)
    expect(rename).toHaveBeenCalledWith('/mock/manga/dirty[1]', 'dirty', {
      echo: false,
    })
  })

  it('should skip already clean names', async () => {
    glob.mockResolvedValue(['/mock/manga/clean'])
    await fileUtils.cleanMangaNames(mockConfig)
    expect(rename).not.toHaveBeenCalled()
  })

  it('should handle empty manga directory', async () => {
    glob.mockResolvedValue([])
    await fileUtils.cleanMangaNames(mockConfig)
    expect(rename).not.toHaveBeenCalled()
  })

  it('should handle glob throwing error', async () => {
    glob.mockRejectedValue(new Error('fail'))
    await expect(fileUtils.cleanMangaNames(mockConfig)).rejects.toThrow('fail')
  })

  it('should clean reserved characters and limit length', async () => {
    glob.mockResolvedValue([
      '/mock/manga/dirty\\/:*?"<>|',
      `/mock/manga/${'b'.repeat(140)}`,
    ])
    await fileUtils.cleanMangaNames(mockConfig)

    const newName = rename.mock.calls.at(0)?.[1]
    expect(newName).not.toMatch(/[\\/:*?"<>|]/)
    expect(rename.mock.calls.at(1)?.[1]?.length).toBeLessThanOrEqual(120)
  })

  it('should avoid collisions by appending a numeric suffix', async () => {
    glob.mockResolvedValue(['/mock/manga/[番外]', '/mock/manga/番外'])
    isExist.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    await fileUtils.cleanMangaNames(mockConfig)

    expect(rename).toHaveBeenCalledWith('/mock/manga/[番外]', 'untitled 2', {
      echo: false,
    })
    expect(rename).not.toHaveBeenCalledWith('/mock/manga/番外', '番外', {
      echo: false,
    })
  })
})

describe('file utils - cleanNovelNames', () => {
  it('should rename dirty files and skip clean ones', async () => {
    glob.mockResolvedValue([
      '/mock/novel/dirty[1].txt',
      '/mock/novel/clean.txt',
    ])
    await fileUtils.cleanNovelNames(mockConfig)
    expect(rename).toHaveBeenCalledTimes(1)
    expect(rename).toHaveBeenCalledWith(
      '/mock/novel/dirty[1].txt',
      'dirty.txt',
      { echo: false },
    )
  })

  it('should handle empty directory and errors', async () => {
    // Test empty directory
    glob.mockResolvedValue([])
    await fileUtils.cleanNovelNames(mockConfig)
    expect(rename).not.toHaveBeenCalled()

    // Test glob error
    glob.mockRejectedValue(new Error('fail'))
    await expect(fileUtils.cleanNovelNames(mockConfig)).rejects.toThrow('fail')
  })

  it('should clean reserved characters and limit length', async () => {
    glob.mockResolvedValue([
      '/mock/novel/dirty\\/:*?"<>|.txt',
      `/mock/novel/${'a'.repeat(140)}.txt`,
    ])
    await fileUtils.cleanNovelNames(mockConfig)

    const newName = rename.mock.calls.at(0)?.[1]
    expect(newName).not.toMatch(/[\\/:*?"<>|]/)
    expect(newName).toMatch(/\.txt$/)

    const longName = rename.mock.calls.at(1)?.[1]
    const baseName = longName?.replace(/\.txt$/, '')
    expect(baseName?.length).toBeLessThanOrEqual(120)
  })

  it.each(['.txt', '.MD'])('清理名称时保留 %s 后缀', async (extension) => {
    glob.mockResolvedValue([`/mock/novel/[番外]测试书${extension}`])
    await fileUtils.cleanNovelNames(mockConfig)

    const targetName = rename.mock.calls.at(0)?.[1]
    expect(targetName).toBe(`测试书${extension}`)
  })

  it('should avoid collisions by appending a numeric suffix', async () => {
    glob.mockResolvedValue(['/mock/novel/[番外].txt'])
    isExist.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    await fileUtils.cleanNovelNames(mockConfig)

    expect(rename).toHaveBeenCalledWith(
      '/mock/novel/[番外].txt',
      'untitled 2.txt',
      { echo: false },
    )
  })
})
