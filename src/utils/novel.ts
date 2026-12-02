import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

export const isNovelFile = (name: string) => /\.(?:txt|md)$/i.test(name)

export const isMarkdown = (name: string) => /\.md$/i.test(name)

export const listNovelFiles = async (directory: string) => {
  const entries = await readdir(directory, { withFileTypes: true }).catch(
    (error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return []
      throw error
    },
  )
  const files = await Promise.all(
    entries
      .filter((entry) => isNovelFile(entry.name))
      .map(async (entry) => {
        const path = join(directory, entry.name)
        if (entry.isFile()) return path
        if (entry.isSymbolicLink()) {
          try {
            if ((await stat(path)).isFile()) return path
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
