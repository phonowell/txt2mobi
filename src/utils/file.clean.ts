import {
  getBasename,
  getDirname,
  getExtname,
  glob,
  isExist,
  rename,
} from 'fire-keeper'

import { listNovelFiles } from './novel.js'

import type { Config } from '../core/config.js'

const RESERVED_CHARACTERS = /[\\/:*?"<>|]/g
const MAX_NAME_LENGTH = 120
const MAX_RENAME_ATTEMPTS = 1000

const stripExtension = (name: string) => name.replace(/\.[^.]+$/, '')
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

const ensureUniqueTargetName = async (source: string, targetName: string) => {
  const currentName = `${getBasename(source)}${getExtname(source)}`
  if (currentName === targetName) return targetName

  const dir = getDirname(source)
  if (!(await isExist(`${dir}/${targetName}`))) return targetName

  const extension = getExtname(targetName)
  const baseName = stripExtension(targetName)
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
    const current = getBasename(path)
    const name = cleanName(current)
    if (name === current) continue

    const target = buildCandidateName(
      name,
      keepExtension ? getExtname(path) : '',
    )
    await rename(path, await ensureUniqueTargetName(path, target), {
      echo: false,
    })
  }
}

export const cleanMangaNames = async (config: Config) =>
  cleanNames(
    await glob(`${config.mangaStorage}/*`, { onlyDirectories: true }),
    false,
  )

export const cleanNovelNames = async (config: Config) =>
  cleanNames(await listNovelFiles(config.novelStorage), true)
