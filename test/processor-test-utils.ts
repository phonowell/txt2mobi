import { afterEach, beforeEach, vi } from 'vitest'

import type * as fireKeeper from 'fire-keeper'
import type * as fsPromises from 'node:fs/promises'
export const mockWrite = vi.fn()
export const mockRead = vi.fn<() => Promise<Buffer>>()
export const mockGlob = vi.fn<() => Promise<string[]>>()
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
/** mock: iconv-lite */
export const mockIconv = {
  decode: vi.fn((_buffer: Buffer, _encoding: string) => 'mock'),
  encodingExists: vi.fn((_encoding: string) => true),
}
export const mockChardetDetect = vi.fn(() => 'UTF-8')

vi.mock('fire-keeper', async (importOriginal) => ({
  ...(await importOriginal<typeof fireKeeper>()),
  glob: mockGlob,
}))
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof fsPromises>()),
  readFile: mockRead,
  writeFile: mockWrite,
}))
vi.mock('jimp', () => ({
  Jimp: { read: mockJimpRead },
}))
vi.mock('iconv-lite', () => ({
  default: mockIconv,
  ...mockIconv,
}))
vi.mock('chardet', () => ({
  detect: mockChardetDetect,
  default: {
    detect: mockChardetDetect,
  },
}))

export const setupProcessorMocks = () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => vi.restoreAllMocks())
}
