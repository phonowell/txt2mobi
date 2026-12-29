import { isUtf8 } from 'node:buffer'
import { readFile } from 'node:fs/promises'

export const readNovel = async (path: string) => {
  const bytes = await readFile(path)
  if (isUtf8(bytes)) return bytes.toString().replace(/^\uFEFF/, '')
  const bom = bytes.subarray(0, 2).toString('hex')
  let encoding = 'gb18030'
  if (bom === 'fffe') encoding = 'utf-16le'
  if (bom === 'feff') encoding = 'utf-16be'
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch (cause) {
    throw new Error(`无法按 ${encoding} 解码 '${path}'，请检查编码`, { cause })
  }
}
