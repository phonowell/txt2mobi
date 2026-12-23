import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { getBasename, runConcurrent } from 'fire-keeper'

import { isNovelFile } from './sources.js'
import { bookNameKey, normalizeSerial } from './serial.js'

import type { Config } from '../core/config.js'

const removeEntries = async (
  directory: string,
  names: string[],
  recursive = false,
) => {
  if (!names.length) return
  const paths = names.map((name) => join(directory, name))
  await runConcurrent(
    5,
    paths.map((path) => () => rm(path, { force: true, recursive })),
  )
}

const readSourceDirectory = async (directory: string) => {
  try {
    return await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      console.warn(`! 跳过清理，找不到源目录 '${directory}'`)
      return null
    }
    throw error
  }
}

export const removeOrphaned = async (config: Config) => {
  const [mangaEntries, novelEntries, documents] = await Promise.all([
    readSourceDirectory(config.mangaStorage),
    readSourceDirectory(config.novelStorage),
    readdir(config.documents, { withFileTypes: true }),
  ])
  if (!mangaEntries || !novelEntries) return 0

  const mangaNames = new Set(
    mangaEntries
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      // 旧版本曾将最后一个点之后的目录名当作扩展名移除。
      .flatMap(({ name }) => [
        bookNameKey(name),
        bookNameKey(getBasename(name)),
      ]),
  )
  const novelNames = new Set(
    novelEntries
      .filter(
        (entry) =>
          (entry.isFile() || entry.isSymbolicLink()) && isNovelFile(entry.name),
      )
      .map((entry) => bookNameKey(getBasename(entry.name))),
  )
  const mobiNames = new Set<string>()
  const orphanedMobis: string[] = []
  for (const entry of documents) {
    if (
      !(entry.isFile() || entry.isSymbolicLink()) ||
      !entry.name.endsWith('.mobi')
    )
      continue
    const name = bookNameKey(getBasename(entry.name))
    if (
      mangaNames.has(name) ||
      novelNames.has(name) ||
      novelNames.has(normalizeSerial(name))
    )
      mobiNames.add(name)
    else orphanedMobis.push(entry.name)
  }
  await removeEntries(config.documents, orphanedMobis)

  const orphanedSdr = documents
    .filter(
      (entry) =>
        entry.isDirectory() &&
        entry.name.endsWith('.sdr') &&
        !mobiNames.has(bookNameKey(getBasename(entry.name))),
    )
    .map((entry) => entry.name)
  await removeEntries(config.documents, orphanedSdr, true)
  return orphanedMobis.length + orphanedSdr.length
}
