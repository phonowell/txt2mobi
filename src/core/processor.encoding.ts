import { readFile } from 'node:fs/promises'

import chardet from 'chardet'
import { runConcurrent, write } from 'fire-keeper'
import iconv from 'iconv-lite'

import { listNovelFiles } from '../utils/novel.js'

import type { Config } from './config.js'

const FALLBACK_ENCODINGS = ['gb18030', 'gbk', 'gb2312']
const ENCODING_CONCURRENCY = 5

const normalizeEncoding = (encoding: string) =>
  encoding.toLowerCase().replace(/[^a-z0-9-]/g, '')

const isUtf8Buffer = (buffer: Buffer) => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    return true
  } catch {
    return false
  }
}

const buildEncodings = (detectedEncoding: string | null) => {
  const normalized = detectedEncoding
    ? normalizeEncoding(detectedEncoding)
    : null

  const candidates =
    normalized && normalized !== 'utf8' && normalized !== 'utf-8'
      ? [normalized, ...FALLBACK_ENCODINGS]
      : FALLBACK_ENCODINGS

  return [...new Set(candidates)]
}

const tryConvertToUtf8 = (
  buffer: Buffer,
  encodings: string[],
): Buffer | null => {
  for (const encoding of encodings) {
    if (!iconv.encodingExists(encoding)) continue
    try {
      return iconv.encode(iconv.decode(buffer, encoding), 'utf-8')
    } catch {
      continue
    }
  }

  return null
}

const fixFileEncoding = async (filePath: string) => {
  const rawBuffer = await readFile(filePath)
  if (isUtf8Buffer(rawBuffer)) return

  try {
    const detectedEncoding = chardet.detect(rawBuffer)
    const utf8Buffer = tryConvertToUtf8(
      rawBuffer,
      buildEncodings(detectedEncoding),
    )
    if (!utf8Buffer) {
      console.warn(`! 编码修复跳过 '${filePath}'，无法识别编码`)
      return
    }
    await write(filePath, utf8Buffer, { echo: false })
  } catch (error) {
    console.warn(
      `! 编码修复跳过 '${filePath}'，${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

export const fixEncoding = async (config: Config) => {
  const textFiles = await listNovelFiles(config.novelStorage)
  await runConcurrent(
    ENCODING_CONCURRENCY,
    textFiles.map((filePath) => () => fixFileEncoding(filePath)),
  )
}
