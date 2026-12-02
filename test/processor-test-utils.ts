/**
 * processor 相关测试通用 mock/setup/断言工具
 * 可直接被 processor.test.ts 及所有 processor 相关测试复用
 */
import { afterEach, beforeEach, vi } from 'vitest'

import type * as fsPromises from 'node:fs/promises'
import type { Mock } from 'vitest'
import type * as novelUtils from '../src/utils/novel.js'

export const mockWrite = vi.fn()
export const mockRead: Mock<
  (path: string, encoding?: string) => Promise<string | Buffer>
> = vi.fn((_path: string, _encoding?: string) =>
  Promise.resolve('mock content'),
)
export const mockListNovelFiles = vi.fn<() => Promise<string[]>>(() =>
  Promise.resolve([]),
)
export const mockGlob = vi.fn<(...args: unknown[]) => Promise<string[]>>(() =>
  Promise.resolve([]),
)
export const mockRunConcurrent = vi.fn(
  (_concurrency: number, tasks: (() => Promise<unknown>)[]) =>
    Promise.all(tasks.map((task) => task())),
)
export const mockGetBasename = vi.fn(
  (p: string) =>
    p
      .split('/')
      .pop()
      ?.replace(/\.[^.]+$/, '') ?? '',
)
export const mockOs = vi.fn(() => 'macos')
export const mockNormalizePath = vi.fn((input: string) => input)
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
  encode: vi.fn((input: string, _encoding: string) =>
    Buffer.from(input, 'utf-8'),
  ),
  decode: vi.fn((_buffer: Buffer, _encoding: string) => 'mock'),
  encodingExists: vi.fn((_encoding: string) => true),
}
export const mockChardetDetect = vi.fn(() => 'UTF-8')

vi.mock('fire-keeper', () => ({
  write: mockWrite,
  glob: mockGlob,
  runConcurrent: mockRunConcurrent,
  getBasename: mockGetBasename,
  normalizePath: mockNormalizePath,
  os: mockOs,
}))
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof fsPromises>()),
  readFile: mockRead,
}))
vi.mock('../src/utils/novel.js', async (importOriginal) => ({
  ...(await importOriginal<typeof novelUtils>()),
  listNovelFiles: mockListNovelFiles,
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

/**
 * 统一 mock processor 相关依赖，并自动清理
 * 可在各测试文件顶层直接调用
 * 支持自定义 mock 行为（如 mockRead.mockImplementation）
 */
export const setupProcessorMocks = () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    clearProcessorMocks()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })
}

/**
 * 清理所有 processor 相关 mock
 * 可用于 beforeEach/afterEach
 */
export const clearProcessorMocks = () => {
  mockWrite.mockClear()
  mockRead.mockClear()
  mockListNovelFiles.mockClear()
  mockGlob.mockClear()
  mockRunConcurrent.mockClear()
  mockGetBasename.mockClear()
  mockOs.mockClear()
  mockNormalizePath.mockClear()
  mockJimpRead.mockClear()
  mockIconv.encode.mockClear()
  mockIconv.decode.mockClear()
  mockIconv.encodingExists.mockClear()
  mockChardetDetect.mockClear()
}

/**
 * 恢复所有 mock（如 vi.restoreAllMocks），可用于 afterEach
 */
export const restoreProcessorMocks = () => {
  vi.restoreAllMocks()
}
