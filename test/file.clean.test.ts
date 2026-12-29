import { basename, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const listSources = vi.fn()
const statEntry = vi.fn()
vi.mock('../src/utils/errors.js', () => ({ statEntry }))
const rename = vi.fn()

vi.mock('node:fs/promises', () => ({ rename }))

vi.mock('../src/utils/sources.js', () => ({
  listMangaDirectories: listSources,
  listNovelFiles: listSources,
}))
const fileUtils = await import('../src/utils/file.clean.js')
beforeEach(() => {
  vi.clearAllMocks()
  listSources.mockResolvedValue([])
  statEntry.mockResolvedValue(false)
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
    listSources.mockResolvedValue(['/mock/manga/dirty[1]', '/mock/manga/clean'])
    await fileUtils.cleanMangaNames(mockConfig)
    expect(rename).toHaveBeenCalledWith(
      '/mock/manga/dirty[1]',
      join(mockConfig.mangaStorage, 'dirty'),
    )
  })

  it('should skip already clean names', async () => {
    listSources.mockResolvedValue(['/mock/manga/clean'])
    await fileUtils.cleanMangaNames(mockConfig)
    expect(rename).not.toHaveBeenCalled()
  })

  it('should handle empty manga directory', async () => {
    listSources.mockResolvedValue([])
    await fileUtils.cleanMangaNames(mockConfig)
    expect(rename).not.toHaveBeenCalled()
  })

  it('should handle listSources throwing error', async () => {
    listSources.mockRejectedValue(new Error('fail'))
    await expect(fileUtils.cleanMangaNames(mockConfig)).rejects.toThrow('fail')
  })

  it('should clean reserved characters and limit length', async () => {
    listSources.mockResolvedValue([
      '/mock/manga/dirty:*?"<>|',
      `/mock/manga/${'b'.repeat(140)}`,
    ])
    await fileUtils.cleanMangaNames(mockConfig)

    const newName = basename(rename.mock.calls.at(0)?.[1])
    expect(newName).not.toMatch(/[\\/:*?"<>|]/)
    expect(basename(rename.mock.calls.at(1)?.[1])).toBe('b'.repeat(120))
  })

  it('should avoid collisions by appending a numeric suffix', async () => {
    listSources.mockResolvedValue(['/mock/manga/[番外]', '/mock/manga/番外'])
    statEntry.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    await fileUtils.cleanMangaNames(mockConfig)

    expect(rename).toHaveBeenCalledWith(
      '/mock/manga/[番外]',
      join(mockConfig.mangaStorage, 'untitled 2'),
    )
    expect(rename).toHaveBeenCalledTimes(1)
  })
})

describe('file utils - cleanNovelNames', () => {
  it('should rename dirty files and skip clean ones', async () => {
    listSources.mockResolvedValue([
      '/mock/novel/dirty[1].txt',
      '/mock/novel/clean.txt',
    ])
    await fileUtils.cleanNovelNames(mockConfig)
    expect(rename).toHaveBeenCalledTimes(1)
    expect(rename).toHaveBeenCalledWith(
      '/mock/novel/dirty[1].txt',
      join(mockConfig.novelStorage, 'dirty.txt'),
    )
  })

  it('should handle empty directory and errors', async () => {
    // Test empty directory
    listSources.mockResolvedValue([])
    await fileUtils.cleanNovelNames(mockConfig)
    expect(rename).not.toHaveBeenCalled()

    // Test listSources error
    listSources.mockRejectedValue(new Error('fail'))
    await expect(fileUtils.cleanNovelNames(mockConfig)).rejects.toThrow('fail')
  })

  it('should clean reserved characters and limit length', async () => {
    listSources.mockResolvedValue([
      '/mock/novel/dirty:*?"<>|.txt',
      `/mock/novel/${'a'.repeat(140)}.txt`,
    ])
    await fileUtils.cleanNovelNames(mockConfig)

    const newName = basename(rename.mock.calls.at(0)?.[1])
    expect(newName).not.toMatch(/[\\/:*?"<>|]/)
    expect(newName).toMatch(/\.txt$/)

    const longName = basename(rename.mock.calls.at(1)?.[1])
    const baseName = longName?.replace(/\.txt$/, '')
    expect(baseName?.length).toBeLessThanOrEqual(120)
  })

  it.each(['.txt', '.MD'])('清理名称时保留 %s 后缀', async (extension) => {
    listSources.mockResolvedValue([`/mock/novel/[番外]测试书${extension}`])
    await fileUtils.cleanNovelNames(mockConfig)

    const targetName = rename.mock.calls.at(0)?.[1]
    expect(targetName).toBe(join(mockConfig.novelStorage, `测试书${extension}`))
  })

  it('should avoid collisions by appending a numeric suffix', async () => {
    listSources.mockResolvedValue(['/mock/novel/[番外].txt'])
    statEntry.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    await fileUtils.cleanNovelNames(mockConfig)

    expect(rename).toHaveBeenCalledWith(
      '/mock/novel/[番外].txt',
      join(mockConfig.novelStorage, 'untitled 2.txt'),
    )
  })
})
