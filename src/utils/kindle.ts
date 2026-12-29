import { randomUUID } from 'node:crypto'
import { copyFile, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'

import { bookNameKey } from './sources.js'
import { statEntry } from './errors.js'
import { isExist } from 'fire-keeper'

import { fileDigest, type Manifest } from './manifest.js'
import type { Config } from '../core/config.js'

export const validateEnv = async (config: Config) => {
  if (!(await isExist(config.kindlegen)))
    throw new Error(`找不到 kindlegen '${config.kindlegen}'`)
  if (!(await isExist(config.documents)))
    throw new Error(`Kindle 未挂载，找不到 '${config.documents}'`)
}

export const prepareVolume = async (
  config: Config,
  manifest: Manifest,
  requestedName: string,
  input: string,
  write: (name: string) => Promise<string>,
) => {
  const previous = manifest.get(bookNameKey(requestedName))
  const name = previous?.name ?? requestedName
  if (previous?.input === input) {
    const file = await statEntry(join(config.documents, `${name}.mobi`))
    if (file?.isFile() && file.size > 0) return 'existing' as const
  }
  return { name, input, path: await write(name) }
}

const verifyTarget = async (path: string, previous?: string) => {
  const file = await statEntry(path)
  if (!file || (file.isFile() && !file.size)) return
  if (!file.isFile() || !previous)
    throw new Error(`同名文件未受管理，请先移走或改名 '${path}'`)
  if (previous !== (await fileDigest(path)))
    throw new Error(`设备文件已被修改，保留原文件 '${path}'`)
}

export const moveToKindle = async (
  config: Config,
  mobiPath: string,
  previous?: string,
) => {
  const target = join(config.documents, basename(mobiPath))
  const staged = join(config.documents, `.txt2mobi-${randomUUID()}.tmp`)
  try {
    await copyFile(mobiPath, staged)
    await verifyTarget(target, previous)
    await rename(staged, target)
  } finally {
    await rm(staged, { force: true })
  }
}
