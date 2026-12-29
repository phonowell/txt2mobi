// vitest for processImages
import { describe, expect, it, vi } from 'vitest'
import { createBatchRunner } from '../src/utils/parallel.js'

import {
  mockListImages,
  mockWrite,
  setupProcessorMocks,
} from './processor-test-utils.js'

vi.mock(import('../src/utils/manifest.js'), async (original) => ({
  ...(await original()),
  fileDigest: (path: string) => Promise.resolve(path),
}))

setupProcessorMocks()

const config = {
  documents: '/mock/documents',
  kindlegen: '/bin/kindlegen',
  mangaMaxWidth: 1280,
  mangaQuality: 80,
  mangaStorage: '/mock/manga',
  novelFileSize: 2,
  novelStorage: '/mock/novel',
  temp: '/tmp',
}

describe('processImages', () => {
  it('存在支持的图片格式时应写入 html 并返回目标路径', async () => {
    mockListImages.mockResolvedValueOnce(['img1.jpg', 'img2.JPEG'])
    const mod = await import('../src/core/processor.images.js')
    const result = await mod.processImages(
      config,
      '/mock',
      new Map(),
      createBatchRunner(),
    )

    expect(result).toMatchObject({ path: '/tmp/mock.html' })
    expect(mockWrite).toHaveBeenCalledTimes(1)
  })

  it('无图片时应标记为空卷且不写入 html', async () => {
    mockListImages.mockResolvedValue([])
    const mod = await import('../src/core/processor.images.js')
    const result = await mod.processImages(
      config,
      '/mock',
      new Map(),
      createBatchRunner(),
    )

    expect(result).toBe('empty')
    expect(mockWrite).not.toHaveBeenCalled()
  })
})
