// vitest for fixEncoding
import { describe, expect, it } from 'vitest'

import {
  mockChardetDetect,
  mockIconv,
  mockRead,
  mockWrite,
  setupProcessorMocks,
} from './processor-test-utils.js'

setupProcessorMocks()

describe('readNovel', () => {
  it('原始内容已是 UTF-8 时不改写文件', async () => {
    const utf8Buffer = Buffer.from('你好，UTF-8', 'utf-8')
    mockRead.mockResolvedValueOnce(utf8Buffer)
    mockChardetDetect.mockReturnValueOnce('GB2312')

    const mod = await import('../src/core/processor.encoding.js')
    expect(await mod.readNovel('book.txt')).toContain('你好')

    expect(mockWrite).not.toHaveBeenCalled()
    expect(mockIconv.decode).not.toHaveBeenCalled()
  })

  it('检测误判为 UTF-8 但字节无效时仍尝试回退转码', async () => {
    const gb2312Buffer = Buffer.from([0xc4, 0xe3, 0xba, 0xc3]) // "你好"
    mockRead.mockResolvedValueOnce(gb2312Buffer)
    mockChardetDetect.mockReturnValueOnce('UTF-8')
    mockIconv.decode.mockImplementationOnce(
      (_buffer: Buffer, encoding: string) => {
        expect(encoding).toBe('gb18030')
        return '你好'
      },
    )

    const mod = await import('../src/core/processor.encoding.js')
    expect(await mod.readNovel('book.txt')).toContain('你好')

    expect(mockWrite).toHaveBeenCalledTimes(1)
    expect(mockIconv.decode).toHaveBeenCalledWith(gb2312Buffer, 'gb18030')
  })

  it('首选编码失败后继续尝试后备编码', async () => {
    const rawBuffer = Buffer.from([0x82, 0xb1, 0x82, 0xf1])
    mockRead.mockResolvedValueOnce(rawBuffer)
    mockChardetDetect.mockReturnValueOnce('gbk')
    mockIconv.decode
      .mockImplementationOnce((_buffer: Buffer, _encoding: string) => {
        throw new Error('decode failed')
      })
      .mockImplementationOnce(() => '你好')

    const mod = await import('../src/core/processor.encoding.js')
    expect(await mod.readNovel('book.txt')).toContain('你好')

    const attemptedEncodings = mockIconv.decode.mock.calls.map(
      (call) => call[1],
    )
    expect(attemptedEncodings.length).toBeGreaterThan(1)
    expect(attemptedEncodings).toContain('gb18030')
    expect(mockWrite).toHaveBeenCalledTimes(1)
  })
})
