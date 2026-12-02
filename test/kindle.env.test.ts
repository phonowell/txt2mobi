// vitest for validateEnv
import { beforeEach, describe, expect, it, vi } from 'vitest'

let isExist: ReturnType<typeof vi.fn>

beforeEach(() => {
  isExist = vi.fn()
  vi.doMock('fire-keeper', () => ({
    isExist,
  }))
  vi.resetModules()
  vi.clearAllMocks()
})

const mockConfig = {
  kindlegen: '/mock/kindlegen',
  documents: '/mock/documents',
  temp: '/mock/temp',
  mangaMaxWidth: 1200,
  mangaQuality: 90,
  mangaStorage: '/mock/manga',
  novelFileSize: 100,
  novelStorage: '/mock/novel',
}

describe('kindle utils - validateEnv', () => {
  it('should validate environment and handle missing dependencies', async () => {
    const kindleUtils = await import('../src/utils/kindle.js')

    // Test missing kindlegen
    isExist.mockResolvedValueOnce(false)
    await expect(kindleUtils.validateEnv(mockConfig)).rejects.toThrow(
      "找不到 kindlegen '/mock/kindlegen'",
    )

    // Test missing documents directory
    isExist.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    await expect(kindleUtils.validateEnv(mockConfig)).rejects.toThrow(
      "Kindle 未挂载，找不到 '/mock/documents'",
    )

    // Test both exist
    isExist.mockResolvedValue(true)
    await expect(kindleUtils.validateEnv(mockConfig)).resolves.toBeUndefined()
  })
})
