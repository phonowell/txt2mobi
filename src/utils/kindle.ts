import { randomUUID } from 'node:crypto'
import { copyFile, rename, rm, lstat } from 'node:fs/promises'
import { basename, join } from 'node:path'

import { isExist } from 'fire-keeper'

import { fileDigest, type Manifest } from './manifest.js'
import type { Config } from '../core/config.js'

export const validateEnv = async (config: Config) => {
  if (!(await isExist(config.kindlegen)))
    throw new Error(`找不到 kindlegen '${config.kindlegen}'`)
  if (!(await isExist(config.documents)))
    throw new Error(`Kindle 未挂载，找不到 '${config.documents}'`)
}

export const isCurrent = async (
  config: Config,
  manifest: Manifest,
  name: string,
  input: string,
) => {
  if (manifest.get(name)?.input !== input) return false
  try {
    const file = await lstat(join(config.documents, `${name}.mobi`))
    return file.isFile() && file.size > 0
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return false
    throw error
  }
}

const verifyTarget = async (path: string, previous?: string) => {
  const file = await lstat(path).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return null
    throw error
  })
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
