import { execFileSync } from 'node:child_process'
import { argv, glob } from 'fire-keeper'

export const getTsFiles = async () => {
  const args = (await argv())._.slice(1).map(String)
  const files = await glob(args.length ? args : './src/**/*.{ts,tsx}')
  return files.filter((path) => /\.tsx?$/.test(path) && !path.endsWith('.d.ts'))
}

export default async (files?: string[]) => {
  const sources = files ?? (await getTsFiles())
  if (!sources.length) return
  for (const tool of ['oxlint', 'oxfmt']) {
    const flags = tool === 'oxlint' ? ['--fix'] : []
    execFileSync(
      process.execPath,
      [
        `node_modules/${tool}/bin/${tool}`,
        ...flags,
        '--no-error-on-unmatched-pattern',
        ...sources,
      ],
      { stdio: 'inherit' },
    )
  }
}
