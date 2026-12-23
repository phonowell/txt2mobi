// vitest for processImages
import { describe, expect, it } from 'vitest'

import {
  mockListImages,
  mockWrite,
  setupProcessorMocks,
} from './processor-test-utils.js'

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
    const result = await mod.processImages(config, '/mock')

    expect(result).toBe('/tmp/mock.html')
    expect(mockWrite).toHaveBeenCalledTimes(1)
  })

  it('无图片时应返回 null 且不写入 html', async () => {
    mockListImages.mockResolvedValue([])
    const mod = await import('../src/core/processor.images.js')
    const result = await mod.processImages(config, '/mock')

    expect(result).toBeNull()
    expect(mockWrite).not.toHaveBeenCalled()
  })
})
