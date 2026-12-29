import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { readNovel } from '../src/core/processor.encoding.js'

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'txt2mobi-encoding-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

it.each([
  ['你好世界', Buffer.from('c4e3bac3cac0bde7', 'hex')],
  ['第一章 你好世界', Buffer.from('b5dad2bbd5c220c4e3bac3cac0bde7', 'hex')],
  ['这是一个测试。', Buffer.from('d5e2cac7d2bbb8f6b2e2cad4a1a3', 'hex')],
  ['你好', Buffer.from('你好')],
  ['你好', Buffer.from('\uFEFF你好', 'utf16le')],
  ['你好', Buffer.from('feff4f60597d', 'hex')],
] as const)('正确读取 %s 并保留源字节', async (text, bytes) => {
  const path = join(dir, 'book.txt')
  await writeFile(path, bytes)
  expect(await readNovel(path)).toBe(text)
  expect(await readFile(path)).toEqual(bytes)
})

it('截断的编码报告文件路径且不覆盖原件', async () => {
  const path = join(dir, 'bad.md')
  const bytes = Buffer.from([0x81])
  await writeFile(path, bytes)
  await expect(readNovel(path)).rejects.toThrow(path)
  expect(await readFile(path)).toEqual(bytes)
})
