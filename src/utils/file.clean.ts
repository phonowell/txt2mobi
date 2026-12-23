import { basename } from 'node:path'
import {
  getBasename,
  getDirname,
  getExtname,
  isExist,
  rename,
} from 'fire-keeper'

import { listMangaDirectories, listNovelFiles } from './sources.js'

import type { Config } from '../core/config.js'

const RESERVED_CHARACTERS = /[\\/:*?"<>|]/g
const MAX_NAME_LENGTH = 120
const MAX_RENAME_ATTEMPTS = 1000

const trimToLength = (name: string, maxLength = MAX_NAME_LENGTH) =>
  name.length > maxLength ? name.slice(0, maxLength).trim() : name

const buildCandidateName = (
  baseName: string,
  extension: string,
  suffix = '',
) => {
  const trimmed = trimToLength(baseName, MAX_NAME_LENGTH - suffix.length)
  const safeBase =
    !trimmed || trimmed === '.' || trimmed === '..' ? 'untitled' : trimmed
  return `${safeBase}${suffix}${extension}`
}

const ensureUniqueTargetName = async (
  source: string,
  baseName: string,
  extension: string,
) => {
  const dir = getDirname(source)
  const targetName = buildCandidateName(baseName, extension)
  if (
    basename(source) === targetName ||
    !(await isExist(`${dir}/${targetName}`))
  )
    return targetName
  for (let index = 2; index < MAX_RENAME_ATTEMPTS; index += 1) {
    const candidate = buildCandidateName(baseName, extension, ` ${index}`)
    if (!(await isExist(`${dir}/${candidate}`))) return candidate
  }
  throw new Error(`cannot find unique name for '${targetName}'`)
}

const cleanName = (name: string) => {
  const replaced = name
    .replace(/!/g, '！')
    .replace(/,/g, '，')
    .replace(/:/g, '：')
    .replace(/\?/g, '？')
    .replace(/《/g, '')
    .replace(/》/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\{.*?\}/g, '')
    .replace(/<.*?>/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

  return trimToLength(replaced.replace(RESERVED_CHARACTERS, ''))
}

const cleanNames = async (paths: string[], keepExtension: boolean) => {
  for (const path of paths) {
    const current = keepExtension ? getBasename(path) : basename(path)
    const cleaned = cleanName(current)
    // 避免去掉前缀后把漫画目录变成隐藏目录。
    const name = keepExtension ? cleaned : cleaned.replace(/^[.\s]+/, '')
    if (name === current) continue

    const target = await ensureUniqueTargetName(
      path,
      name,
      keepExtension ? getExtname(path) : '',
    )
    await rename(path, target, {
      echo: false,
    })
  }
}

export const cleanMangaNames = async (config: Config) =>
  cleanNames(await listMangaDirectories(config.mangaStorage), false)

export const cleanNovelNames = async (config: Config) =>
  cleanNames(await listNovelFiles(config.novelStorage), true)
