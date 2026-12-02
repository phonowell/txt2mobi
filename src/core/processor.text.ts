// 文本处理相关
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { getBasename, write } from 'fire-keeper'

import { HTML_TEMPLATE } from '../constants/html.js'
import { formatHtmlLines } from '../utils/format.js'

import type { Config } from './config.js'

export const processText = async (config: Config, filePath: string) => {
  const basename = getBasename(filePath)
  const target = join(config.temp, `${basename}.html`)

  const content = await readFile(filePath, 'utf8')
  if (!content?.trim()) return null

  const htmlLines = formatHtmlLines(content)
  if (!htmlLines.length) return null

  const htmlContent = HTML_TEMPLATE.replace('{{content}}', () =>
    htmlLines.join('\n'),
  )
  await write(target, htmlContent, { echo: false })
  return target
}
