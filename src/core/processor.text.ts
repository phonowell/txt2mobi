import { getBasename, runConcurrent } from 'fire-keeper'

import { createChunks } from '../utils/chunk.js'
import { formatHtmlLines, writeHtml } from '../utils/format.js'
import { mobiExists } from '../utils/kindle.js'
import { isMarkdown } from '../utils/sources.js'
import { readNovel } from './processor.encoding.js'
import { renderMarkdownVolumes } from './processor.markdown.js'
import type { Config } from './config.js'

export const splitText = async (config: Config, source: string) => {
  const content = await readNovel(source)
  const markdown = isMarkdown(source)
  const volumes = markdown
    ? await renderMarkdownVolumes(content, source, config.novelFileSize)
    : createChunks(
        content.replace(/\r/g, '').split('\n'),
        config.novelFileSize,
        (line) => line.length + 1,
      ).map((lines) => lines.join('\n'))
  if (!content.trim() || !volumes.length)
    throw new Error(`found no content in '${source}'`)

  const name = getBasename(source)
  return runConcurrent(
    5,
    volumes.map((volume, index) => async () => {
      const basename = `${name}-${String(index + 1).padStart(2, '0')}`
      if (await mobiExists(config, basename))
        return { basename, existing: true, path: null }
      const body = markdown ? volume : formatHtmlLines(volume).join('\n')
      const path = body ? await writeHtml(config.temp, basename, body) : null
      return { basename, existing: false, path }
    }),
  )
}
