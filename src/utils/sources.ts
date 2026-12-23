import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

export const isNovelFile = (name: string) => /\.(?:txt|md)$/i.test(name)

export const isMarkdown = (name: string) => /\.md$/i.test(name)

const listSources = async (
  directory: string,
  kind: 'file' | 'directory',
  matches: (name: string) => boolean,
  optional = true,
) => {
  const entries = await readdir(directory, { withFileTypes: true }).catch(
    (error: unknown) => {
      if (
        optional &&
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      )
        return []
      throw error
    },
  )
  const check = kind === 'directory' ? 'isDirectory' : 'isFile'
  const files = await Promise.all(
    entries
      .filter((entry) => matches(entry.name))
      .map(async (entry) => {
        const path = join(directory, entry.name)
        if (entry[check]()) return path
        if (entry.isSymbolicLink()) {
          try {
            if ((await stat(path))[check]()) return path
          } catch (error) {
            if (
              !(
                error instanceof Error &&
                'code' in error &&
                error.code === 'ENOENT'
              )
            )
              throw error
          }
        }
        return null
      }),
  )
  return files.filter((path) => path !== null)
}

export const listNovelFiles = (directory: string) =>
  listSources(directory, 'file', isNovelFile)
export const listMangaDirectories = (directory: string) =>
  listSources(directory, 'directory', (name) => !name.startsWith('.'))
export const listImages = (directory: string) =>
  listSources(
    directory,
    'file',
    (name) => !name.startsWith('.') && /\.(?:jpe?g|png)$/i.test(name),
    false,
  )
