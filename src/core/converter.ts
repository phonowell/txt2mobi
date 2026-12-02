import { getBasename, glob, runConcurrent } from 'fire-keeper'

import { cleanMangaNames, cleanNovelNames } from '../utils/file.js'
import { mobiExists, moveToKindle } from '../utils/kindle.js'
import { isMarkdown, listNovelFiles } from '../utils/novel.js'
import { bookNameKey } from '../utils/serial.js'

import {
  convertToMobi,
  fixEncoding,
  processImages,
  processText,
  splitText,
} from './processor.js'

import type { Config } from './config.js'

const BOOK_CONCURRENCY = 3

type Book = {
  source: string
  basename: string
  render: () => Promise<string | null>
}

const prepareManga = async (config: Config): Promise<Book[]> => {
  await cleanMangaNames(config)
  const sources = await glob(`${config.mangaStorage}/*`, {
    onlyDirectories: true,
  })

  return sources.map((source) => ({
    source,
    basename: getBasename(source),
    render: () => processImages(config, source),
  }))
}

const prepareNovels = async (
  config: Config,
  errors: unknown[],
): Promise<Book[]> => {
  await cleanNovelNames(config)
  await fixEncoding(config)

  const sources = await listNovelFiles(config.novelStorage)
  const books = await runConcurrent(
    BOOK_CONCURRENCY,
    sources.map((source) => async () => {
      let volumes: string[]
      try {
        volumes = await splitText(config, source)
      } catch (error) {
        errors.push(error)
        return []
      }
      return volumes.map((file) => ({
        source,
        basename: getBasename(file),
        render: () =>
          isMarkdown(source)
            ? Promise.resolve(file)
            : processText(config, file),
      }))
    }),
  )
  return books.flat()
}

export const convertBooks = async (config: Config) => {
  const errors: unknown[] = []
  const groups = await Promise.allSettled([
    prepareManga(config),
    prepareNovels(config, errors),
  ])
  const books = groups.flatMap((group) => {
    if (group.status === 'fulfilled') return group.value
    errors.push(group.reason)
    return []
  })
  const sourcesByName = new Map<string, string>()
  const conflicts = new Set<string>()
  for (const { basename, source } of books) {
    const key = bookNameKey(basename)
    const conflict = sourcesByName.get(key)
    if (conflict !== undefined) {
      errors.push(
        new Error(
          `duplicate MOBI name '${basename}.mobi' for '${conflict}' and '${source}'`,
        ),
      )
      conflicts.add(conflict)
      conflicts.add(source)
    } else {
      sourcesByName.set(key, source)
    }
  }

  const ready = books.filter(({ source }) => !conflicts.has(source))
  let synced = 0
  let existing = 0
  let empty = 0
  await runConcurrent(
    BOOK_CONCURRENCY,
    ready.map(({ basename, render }) => async () => {
      try {
        if (await mobiExists(config, basename)) {
          existing += 1
          return
        }
        const htmlPath = await render()
        if (!htmlPath) {
          empty += 1
          return
        }
        const mobiPath = await convertToMobi(config, htmlPath)
        await moveToKindle(config, mobiPath)
        synced += 1
      } catch (error) {
        errors.push(error)
      }
    }),
  )
  return { synced, existing, empty, errors }
}
