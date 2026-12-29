import { readdir, stat } from 'node:fs/promises'
import { join, parse } from 'node:path'
import { isMissing } from './errors.js'

export const bookNameKey = (name: string) => name.normalize('NFC').toLowerCase()
export const novelNameKey = (path: string) => bookNameKey(parse(path).name)
export const isMarkdown = (name: string) => /\.md$/i.test(name)

const matches = {
  novel: (name: string) => /\.(?:txt|md)$/i.test(name),
  manga: (name: string) => !name.startsWith('.'),
  image: (name: string) =>
    !name.startsWith('.') && /\.(?:jpe?g|png)$/i.test(name),
}

const listSources = async (
  directory: string,
  kind: keyof typeof matches,
  unavailable?: Map<string, string>,
) => {
  const entries = await readdir(directory, { withFileTypes: true })
  const check = kind === 'manga' ? 'isDirectory' : 'isFile'
  const files = await Promise.all(
    entries
      .filter((entry) => matches[kind](entry.name))
      .map(async (entry) => {
        const path = join(directory, entry.name)
        if (entry[check]()) return path
        if (!entry.isSymbolicLink()) return null
        if ((await linkTarget(path))?.[check]()) return path
        // 单页失效不能当作删页，否则会用缺页版本覆盖整本漫画。
        if (kind === 'image') throw new Error(`${path}:漫画图片链接不可用`)
        const key =
          kind === 'novel' ? novelNameKey(path) : bookNameKey(entry.name)
        unavailable?.set(key, path)
        return null
      }),
  )
  return files.filter((path) => path !== null)
}

export const listNovelFiles = (
  directory: string,
  unavailable?: Map<string, string>,
) => listSources(directory, 'novel', unavailable)

export const listMangaDirectories = (
  directory: string,
  unavailable?: Map<string, string>,
) => listSources(directory, 'manga', unavailable)

export const listImages = (directory: string) => listSources(directory, 'image')

// 漫画占用完整书名，小说占用同名的两位及以上数字分卷。
export const createSourceIndex = () => {
  const manga = new Map<string, string>()
  const novels = new Map<string, string>()
  const owner = (key: string) => {
    const novel = /^(.*)-[0-9]{2,}$/s.exec(key)?.[1]
    return (
      manga.get(key) ?? (novel === undefined ? undefined : novels.get(novel))
    )
  }
  return { manga, novels, owner }
}

const linkTarget = (path: string) =>
  stat(path).catch((error: unknown) => {
    if (isMissing(error)) return null
    throw error
  })
