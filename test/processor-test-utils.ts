import { afterEach, beforeEach, vi } from 'vitest'

import type * as fsPromises from 'node:fs/promises'
export const mockWrite = vi.fn()
export const mockListImages = vi.fn<() => Promise<string[]>>()
/** mock: jimp.Jimp.read */
export const mockJimpRead = vi.fn(() => ({
  width: 100,
  height: 200,
  rotate: vi.fn(),
  resize: vi.fn(),
  greyscale: vi.fn(),
  getBuffer: vi.fn((_type: string, _opts: unknown) =>
    Promise.resolve(Buffer.from('mock', 'utf-8')),
  ),
}))
vi.mock(import('../src/utils/sources.js'), async (original) => ({
  ...(await original()),
  listImages: mockListImages,
}))
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof fsPromises>()),
  writeFile: mockWrite,
}))
vi.mock('jimp', () => ({
  Jimp: { read: mockJimpRead },
}))
export const setupProcessorMocks = () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => vi.restoreAllMocks())
}
