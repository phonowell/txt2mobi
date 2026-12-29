import { basename } from 'node:path'
import { runConcurrent } from 'fire-keeper'

import { cleanMangaNames, cleanNovelNames } from '../utils/file.clean.js'
import { moveToKindle } from '../utils/kindle.js'
import {
  fileDigest,
  loadManifest,
  saveManifest,
  type Manifest,
} from '../utils/manifest.js'
import { listMangaDirectories, listNovelFiles } from '../utils/sources.js'
import { bookNameKey } from '../utils/serial.js'

import { processImages } from './processor.images.js'
import { convertToMobi } from './processor.mobi.js'
import { splitText } from './processor.text.js'

import type { Config } from './config.js'

const BOOK_CONCURRENCY = 3

type Book = {
  source: string
  basename: string
  volume?: 'empty' | 'existing' | { input: string; path: string }
}

const prepareManga = async (config: Config): Promise<Book[]> => {
  await cleanMangaNames(config)
  const sources = await listMangaDirectories(config.mangaStorage)

  return sources.map((source) => ({
    source,
    basename: basename(source),
  }))
}

const prepareNovels = async (
  config: Config,
  errors: unknown[],
  manifest: Manifest,
): Promise<Book[]> => {
  await cleanNovelNames(config)

  const sources = await listNovelFiles(config.novelStorage)
  const books = await runConcurrent(
    BOOK_CONCURRENCY,
    sources.map((source) => async () => {
      try {
        const volumes = await splitText(config, source, manifest)
        return volumes.map((volume) => ({
          source,
          ...volume,
        }))
      } catch (error) {
        errors.push(error)
        return []
      }
    }),
  )
  return books.flat()
}

export const convertBooks = async (config: Config) => {
  const manifest = await loadManifest(config.documents)
  const errors: unknown[] = []
  const groups = await Promise.allSettled([
    prepareManga(config),
    prepareNovels(config, errors, manifest),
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
    ready.map((book) => async () => {
      try {
        const volume =
          book.volume ?? (await processImages(config, book.source, manifest))
        if (volume === 'existing') {
          existing += 1
          return
        }
        if (volume === 'empty') {
          empty += 1
          return
        }
        const mobiPath = await convertToMobi(config, volume.path)
        const output = await fileDigest(mobiPath)
        await moveToKindle(
          config,
          mobiPath,
          manifest.get(book.basename)?.output,
        )
        manifest.set(book.basename, { input: volume.input, output })
        synced += 1
      } catch (error) {
        errors.push(error)
      }
    }),
  )
  if (synced) await saveManifest(config.documents, manifest)
  return {
    expected: new Set(sourcesByName.keys()),
    synced,
    existing,
    empty,
    errors,
  }
}
