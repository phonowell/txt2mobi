import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getBasename } from 'fire-keeper'

const BASENAME_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
})

export const escapeHtml = (input: string) =>
  input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

// 按文件名排序
export const sortByBasename = (paths: string[]) =>
  paths.sort((a, b) => {
    const nameA = getBasename(a)
    const nameB = getBasename(b)
    return BASENAME_COLLATOR.compare(nameA, nameB)
  })

// 文本格式化
export const formatHtmlLines = (content: string) =>
  content
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .split('\n')
    .map((line) => {
      const trimmedLine = line.trim()
      if (!trimmedLine) return ''
      return `<p>${escapeHtml(trimmedLine)}</p>`
    })
    .filter(Boolean)

export const writeHtml = async (
  directory: string,
  name: string,
  body: string,
) => {
  const path = join(directory, name + '.html')
  const html =
    '<html lang="zh-cmn-Hans"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/></head><body>' +
    body +
    '</body></html>'
  await writeFile(path, html)
  return path
}
