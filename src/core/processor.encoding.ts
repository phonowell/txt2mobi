import { isUtf8 } from 'node:buffer'
import { readFile, writeFile } from 'node:fs/promises'

import chardet from 'chardet'
import iconv from 'iconv-lite'

export const readNovel = async (path: string) => {
  const bytes = await readFile(path)
  if (isUtf8(bytes)) return bytes.toString()

  try {
    const detected = chardet
      .detect(bytes)
      ?.toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
    const candidates = new Set([detected, 'gb18030', 'gbk', 'gb2312'])
    for (const encoding of candidates) {
      if (
        !encoding ||
        /^utf-?8$/.test(encoding) ||
        !iconv.encodingExists(encoding)
      )
        continue
      let content: string
      try {
        content = iconv.decode(bytes, encoding)
      } catch {
        continue
      }
      await writeFile(path, content)
      return content
    }
    console.warn(`! 编码修复跳过 '${path}'，无法识别编码`)
  } catch (error) {
    console.warn(
      `! 编码修复跳过 '${path}'，${error instanceof Error ? error.message : String(error)}`,
    )
  }
  return bytes.toString()
}
