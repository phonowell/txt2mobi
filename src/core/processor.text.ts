import { parse } from 'node:path'
import type { BatchRunner } from '../utils/parallel.js'

import { createChunks } from '../utils/chunk.js'
import { formatHtmlLines, writeHtml } from '../utils/format.js'
import { prepareVolume } from '../utils/kindle.js'
import { digest, type Manifest } from '../utils/manifest.js'
import { isMarkdown } from '../utils/sources.js'
import { readNovel } from './processor.encoding.js'
import { renderMarkdownVolumes } from './processor.markdown.js'
import type { Config } from './config.js'

export const splitText = async (
  config: Config,
  source: string,
  manifest: Manifest,
  runBatch: BatchRunner,
) => {
  const content = await readNovel(source)
  const markdown = isMarkdown(source)
  const volumes = markdown
    ? await renderMarkdownVolumes(
        content,
        source,
        config.novelFileSize,
        runBatch,
      )
    : createChunks(
        content.replace(/\r/g, '').split('\n'),
        config.novelFileSize,
        (line) => line.length + 1,
      ).map((lines) => lines.join('\n'))
  if (!content.trim() || !volumes.length)
    throw new Error(`found no content in '${source}'`)

  const { name } = parse(source)
  return runBatch(
    volumes.map((part, index) => async () => {
      const basename = `${name}-${String(index + 1).padStart(2, '0')}`
      const body = markdown ? part : formatHtmlLines(part).join('\n')
      const volume = body
        ? await prepareVolume(
            config,
            manifest,
            basename,
            digest(body),
            (target) => writeHtml(config.temp, target, body),
          )
        : ('empty' as const)
      return { basename, volume }
    }),
  )
}
