import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { isMissing } from './errors.js'
import { fileDigest, loadManifest, saveManifest } from './manifest.js'
import { bookNameKey } from './serial.js'

import type { Config } from '../core/config.js'

const readSourceDirectory = async (directory: string) => {
  try {
    return await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) {
      console.warn(`! 跳过清理，找不到源目录 '${directory}'`)
      return null
    }
    throw error
  }
}

export const removeOrphaned = async (
  config: Config,
  expected: ReadonlySet<string>,
) => {
  const [mangaEntries, novelEntries, documents] = await Promise.all([
    readSourceDirectory(config.mangaStorage),
    readSourceDirectory(config.novelStorage),
    readdir(config.documents, { withFileTypes: true }),
  ])
  if (!mangaEntries || !novelEntries) return 0

  const mangaNames = new Set(
    mangaEntries
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      // 扫描会跳过暂时失效的链接，清理时仍保护完整同名书籍。
      .map(({ name }) => bookNameKey(name)),
  )
  const manifest = await loadManifest(config.documents)
  const present = new Set<string>()
  let removed = 0
  for (const entry of documents) {
    if (!entry.isFile() || !entry.name.endsWith('.mobi')) continue
    const name = entry.name.slice(0, -5)
    const record = manifest.get(name)
    if (!record) continue
    const key = bookNameKey(name)
    if (expected.has(key) || mangaNames.has(key)) {
      present.add(name)
      continue
    }
    const path = join(config.documents, entry.name)
    if ((await fileDigest(path)) !== record.output) {
      console.warn(`! 设备文件已被修改，跳过清理 '${path}'`)
      continue
    }
    await rm(path)
    removed++
  }
  if (present.size !== manifest.size) {
    for (const name of manifest.keys())
      if (!present.has(name)) manifest.delete(name)
    await saveManifest(config.documents, manifest)
  }
  return removed
}
