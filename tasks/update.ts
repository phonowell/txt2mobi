import { exec } from 'fire-keeper'
import pkg from '../package.json' with { type: 'json' }

export default async () => {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const names = Object.entries(deps)
    .filter(([, version]) => !/^\d/.test(version))
    .map(([name]) => name)
  if (names.length) await exec(`pnpm update --latest ${names.join(' ')}`)
}
