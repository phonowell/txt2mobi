import { join } from 'node:path'

import { runConcurrent, write } from 'fire-keeper'

import type { Config } from '../core/config.js'

export const createChunks = <T>(
  parts: T[],
  maxSize: number,
  measure: (part: T) => number,
): T[][] => {
  const chunks: T[][] = []
  let current: T[] = []
  let charCount = 0

  for (const part of parts) {
    const size = measure(part)
    if (current.length && charCount + size > maxSize) {
      chunks.push(current)
      current = []
      charCount = 0
    }
    current.push(part)
    charCount += size
  }
  if (current.length) chunks.push(current)
  return chunks
}

export const writeChunkFiles = (
  chunks: string[],
  basename: string,
  config: Config,
  extension: '.txt' | '.html',
): Promise<string[]> =>
  runConcurrent(
    5,
    chunks.map((chunk, index) => async () => {
      const serial = (index + 1).toString().padStart(2, '0')
      const target = join(config.temp, `${basename}-${serial}${extension}`)
      await write(target, chunk, { echo: false })
      return target
    }),
  )
