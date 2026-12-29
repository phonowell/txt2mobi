import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import { isMissing } from '../utils/errors.js'
import type { BatchRunner } from '../utils/parallel.js'
import { Marked } from 'marked'

import { createChunks } from '../utils/chunk.js'
import { escapeHtml } from '../utils/format.js'

const markdown = new Marked({
  renderer: {
    html: ({ text }) => escapeHtml(text),
    image: ({ href, text }) =>
      /^data:image\/(?:png|jpeg);base64,/.test(href) ? false : escapeHtml(text),
  },
})

export const renderMarkdownVolumes = async (
  content: string,
  filePath: string,
  fileSize: number,
  runBatch: BatchRunner,
) => {
  const tokens = markdown.lexer(content)
  const baseUrl = pathToFileURL(filePath).href
  const imageTasks: Array<() => Promise<void>> = []
  markdown.walkTokens(tokens, (token) => {
    if (token.type !== 'image' || typeof token.href !== 'string') return
    const url = URL.parse(token.href, baseUrl)
    if (url?.protocol !== 'file:' || url.hostname) return
    const ext = url.pathname.match(/\.(png|jpe?g)$/i)?.[1]?.toLowerCase()
    if (!ext) return
    imageTasks.push(async () => {
      try {
        const buffer = await readFile(url)
        const mime = ext === 'png' ? 'png' : 'jpeg'
        token.href = `data:image/${mime};base64,${buffer.toString('base64')}`
      } catch (error) {
        if (isMissing(error)) return
        throw error
      }
    })
  })
  await runBatch(imageTasks)

  const blocks = tokens.filter((token) => token.raw.trim())
  const volumes = createChunks(blocks, fileSize, (token) => token.raw.length)
  return volumes
    .map((volume) => markdown.parser(volume))
    .filter((html) => html.trim())
}
