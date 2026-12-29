import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import fixExtensions from '../tasks/fix-extensions.js'

const { getTsFiles } = vi.hoisted(() => ({ getTsFiles: vi.fn() }))
vi.mock('../tasks/format.js', () => ({ default: vi.fn(), getTsFiles }))

it('只补相对路径后缀，跳过旧别名、包名和已有后缀', async () => {
  const root = await mkdtemp(join(tmpdir(), 'txt2mobi-imports-'))
  try {
    const source = join(root, 'index.ts')
    const imports = [
      "import '@/utils/format'",
      "import 'pkg'",
      "import './other.js'",
      "export * from './other'",
    ].join('\n')
    await writeFile(source, imports)
    await writeFile(join(root, 'other.ts'), 'export const value = 1')
    getTsFiles.mockResolvedValue([source])
    await fixExtensions()
    await fixExtensions()
    expect(await readFile(source, 'utf8')).toBe(
      imports.replace("from './other'", "from './other.js'"),
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
