import { randomUUID } from 'node:crypto'
import { copyFile, rename, rm, lstat } from 'node:fs/promises'
import { basename, join } from 'node:path'

import { isMissing } from './errors.js'
import { isExist } from 'fire-keeper'

import { fileDigest, type Manifest } from './manifest.js'
import type { Config } from '../core/config.js'

export const validateEnv = async (config: Config) => {
  if (!(await isExist(config.kindlegen)))
    throw new Error(`找不到 kindlegen '${config.kindlegen}'`)
  if (!(await isExist(config.documents)))
    throw new Error(`Kindle 未挂载，找不到 '${config.documents}'`)
}

const targetFile = (path: string) =>
  lstat(path).catch((error: unknown) => {
    if (isMissing(error)) return null
    throw error
  })

export const prepareVolume = async (
  config: Config,
  manifest: Manifest,
  name: string,
  input: string,
  write: () => Promise<string>,
) => {
  if (manifest.get(name)?.input === input) {
    const file = await targetFile(join(config.documents, `${name}.mobi`))
    if (file?.isFile() && file.size > 0) return 'existing' as const
  }
  return { input, path: await write() }
}

const verifyTarget = async (path: string, previous?: string) => {
  const file = await targetFile(path)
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
