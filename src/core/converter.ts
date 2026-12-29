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
import {
  bookNameKey,
  listMangaDirectories,
  listNovelFiles,
  novelNameKey,
  createSourceIndex,
} from '../utils/sources.js'

import { createBatchRunner, type BatchRunner } from '../utils/parallel.js'
import { processImages } from './processor.images.js'
import { convertToMobi } from './processor.mobi.js'
import { splitText } from './processor.text.js'

import type { Config } from './config.js'

const BOOK_CONCURRENCY = 3

const prepareManga = async (
  config: Config,
  unavailable: Map<string, string>,
) => {
  await cleanMangaNames(config)
  const sources = await listMangaDirectories(config.mangaStorage, unavailable)

  return sources.map((source) => ({
    source,
    basename: basename(source),
    volume: undefined,
  }))
}

const prepareNovels = async (
  config: Config,
  errors: unknown[],
  manifest: Manifest,
  unavailable: Map<string, string>,
  runBatch: BatchRunner,
) => {
  await cleanNovelNames(config)

  const sources = await listNovelFiles(config.novelStorage, unavailable)
  const books = await runConcurrent(
    BOOK_CONCURRENCY,
    sources.map((source) => async () => {
      try {
        const volumes = await splitText(config, source, manifest, runBatch)
        return volumes.map((volume) => ({
          source,
          ...volume,
        }))
      } catch (error) {
        unavailable.set(novelNameKey(source), source)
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
  const runBatch = createBatchRunner()
  const unavailable = createSourceIndex()
  const [manga, novels] = await Promise.allSettled([
    prepareManga(config, unavailable.manga),
    prepareNovels(config, errors, manifest, unavailable.novels, runBatch),
  ])
  // 等两组准备都结束再退出，避免清理仍在使用的临时目录。
  if (manga.status === 'rejected') throw manga.reason
  if (novels.status === 'rejected') throw novels.reason
  const books = [...manga.value, ...novels.value]
  const sourcesByName = new Map<string, string>()
  const conflicts = new Set<string>()
  for (const { basename, source } of books) {
    const key = bookNameKey(basename)
    const conflict = sourcesByName.get(key) ?? unavailable.owner(key)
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

  const expected = { volumes: new Set<string>(), novels: new Set<string>() }
  // 链接在清理前可能消失，保留扫描时已知的离线来源。
  for (const key of manifest.keys()) {
    if (unavailable.owner(key)) expected.volumes.add(key)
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
          book.volume ??
          (await processImages(config, book.source, manifest, runBatch))
        if (book.volume !== undefined) expected.novels.add(book.source)
        if (volume === 'empty') {
          empty += 1
          return
        }
        const key = bookNameKey(book.basename)
        expected.volumes.add(key)
        if (volume === 'existing') {
          existing += 1
          return
        }
        const mobiPath = await convertToMobi(config, volume.path)
        const output = await fileDigest(mobiPath)
        await moveToKindle(config, mobiPath, manifest.get(key)?.output)
        manifest.set(key, { name: volume.name, input: volume.input, output })
        synced += 1
      } catch (error) {
        errors.push(error)
      }
    }),
  )
  if (synced) await saveManifest(config.documents, manifest)
  return {
    expected,
    synced,
    existing,
    empty,
    errors,
  }
}
