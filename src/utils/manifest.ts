import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

type RecordEntry = { input: string; output: string }
export type Manifest = Map<string, RecordEntry>
const filename = '.txt2mobi.json'

export const digest = (text: string) =>
  createHash('sha256').update(text).digest('hex')

export const fileDigest = async (path: string) => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

export const loadManifest = async (directory: string): Promise<Manifest> => {
  const path = join(directory, filename)
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return new Map()
    throw error
  }
  const data = JSON.parse(text)
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error(`同步清单损坏 '${path}'`)
  const manifest: Manifest = new Map()
  for (const [name, entry] of Object.entries(data)) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      !('input' in entry) ||
      typeof entry.input !== 'string' ||
      !('output' in entry) ||
      typeof entry.output !== 'string'
    )
      throw new Error(`同步清单损坏 '${path}'`)
    manifest.set(name, { input: entry.input, output: entry.output })
  }
  return manifest
}

export const saveManifest = async (directory: string, manifest: Manifest) => {
  const staged = join(directory, `.txt2mobi-${randomUUID()}.tmp`)
  try {
    await writeFile(staged, JSON.stringify(Object.fromEntries(manifest)))
    await rename(staged, join(directory, filename))
  } finally {
    await rm(staged, { force: true })
  }
}
