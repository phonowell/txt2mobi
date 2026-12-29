import { rename } from 'node:fs/promises'
import { join, parse } from 'node:path'

import { statEntry } from './errors.js'
import { listMangaDirectories, listNovelFiles } from './sources.js'

import type { Config } from '../core/config.js'

const RESERVED_CHARACTERS = /[\\/:*?"<>|]/g
const MAX_NAME_LENGTH = 120
const MAX_RENAME_ATTEMPTS = 1000

const uniqueTarget = async (dir: string, name: string, extension: string) => {
  for (let index = 1; index < MAX_RENAME_ATTEMPTS; index++) {
    const suffix = index === 1 ? '' : ` ${index}`
    const base = name.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd()
    const target = join(dir, base + suffix + extension)
    if (!(await statEntry(target))) return target
  }
  throw new Error(`cannot find unique name for '${name}${extension}'`)
}

const cleanName = (name: string) =>
  name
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
    .replace(RESERVED_CHARACTERS, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

const cleanNames = async (paths: string[], keepExtension: boolean) => {
  for (const path of paths) {
    const { dir, base, name, ext } = parse(path)
    const cleaned = cleanName(keepExtension ? name : base)
    // 避免去掉前缀后把漫画目录变成隐藏目录。
    const title = keepExtension ? cleaned : cleaned.replace(/^[.\s]+/, '')
    const extension = keepExtension ? ext : ''
    if (title.length <= MAX_NAME_LENGTH && title + extension === base) continue
    const safe = !title || title === '.' || title === '..' ? 'untitled' : title
    const target = await uniqueTarget(dir, safe, extension)
    await rename(path, target)
  }
}

export const cleanMangaNames = async (config: Config) =>
  cleanNames(await listMangaDirectories(config.mangaStorage), false)

export const cleanNovelNames = async (config: Config) =>
  cleanNames(await listNovelFiles(config.novelStorage), true)
