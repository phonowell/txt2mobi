import { randomUUID } from 'node:crypto'
import { copyFile, rename, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'

import { isExist } from 'fire-keeper'

import type { Config } from '../core/config.js'

export const validateEnv = async (config: Config) => {
  if (!(await isExist(config.kindlegen)))
    throw new Error(`找不到 kindlegen '${config.kindlegen}'`)
  if (!(await isExist(config.documents)))
    throw new Error(`Kindle 未挂载，找不到 '${config.documents}'`)
}

export const mobiExists = async (config: Config, name: string) => {
  try {
    const file = await stat(join(config.documents, `${name}.mobi`))
    return file.isFile() && file.size > 0
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return false
    throw error
  }
}

export const moveToKindle = async (config: Config, mobiPath: string) => {
  const target = join(config.documents, basename(mobiPath))
  const staged = join(config.documents, `.txt2mobi-${randomUUID()}.tmp`)
  try {
    await copyFile(mobiPath, staged)
    await rename(staged, target)
  } finally {
    await rm(staged, { force: true })
  }
}
