import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { isMissing, statEntry } from './errors.js'
import { fileDigest, loadManifest, saveManifest } from './manifest.js'
import {
  bookNameKey,
  listNovelFiles,
  novelNameKey,
  createSourceIndex,
} from './sources.js'

import type { Config } from '../core/config.js'

const skipMissing = (directory: string) => (error: unknown) => {
  if (!isMissing(error)) throw error
  console.warn(`! 跳过清理，找不到源目录 '${directory}'`)
  return null
}

export const removeOrphaned = async (
  config: Config,
  expected: { volumes: ReadonlySet<string>; novels: ReadonlySet<string> },
) => {
  const protectedSources = createSourceIndex()
  const [mangaEntries, novels] = await Promise.all([
    // 漫画目录或链接本身就能证明同名书仍需保留，无需访问链接目标。
    readdir(config.mangaStorage, { withFileTypes: true }).catch(
      skipMissing(config.mangaStorage),
    ),
    listNovelFiles(config.novelStorage, protectedSources.novels).catch(
      skipMissing(config.novelStorage),
    ),
  ])
  if (!mangaEntries || !novels) return 0

  for (const entry of mangaEntries) {
    if (entry.isDirectory() || entry.isSymbolicLink())
      protectedSources.manga.set(
        bookNameKey(entry.name),
        join(config.mangaStorage, entry.name),
      )
  }
  // 扫描后新增或恢复的来源尚未分卷。
  for (const source of novels) {
    if (!expected.novels.has(source))
      protectedSources.novels.set(novelNameKey(source), source)
  }
  const manifest = await loadManifest(config.documents)
  const initialSize = manifest.size
  let removed = 0
  for (const [key, record] of manifest) {
    const path = join(config.documents, record.name + '.mobi')
    const file = await statEntry(path)
    if (file?.isFile()) {
      if (expected.volumes.has(key) || protectedSources.owner(key)) continue
      if ((await fileDigest(path)) !== record.output) {
        console.warn(`! 设备文件已被修改，跳过清理 '${path}'`)
      } else {
        await rm(path)
        removed++
      }
    }
    manifest.delete(key)
  }
  if (manifest.size !== initialSize)
    await saveManifest(config.documents, manifest)
  return removed
}
