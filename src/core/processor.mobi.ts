import { spawn } from 'node:child_process'
import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { getBasename, isExist } from 'fire-keeper'

import type { Config } from './config.js'

const runKindlegen = (executable: string, htmlPath: string) =>
  new Promise<{ exitCode: number | null; diagnostics: string }>(
    (resolve, reject) => {
      const child = spawn(
        executable,
        [htmlPath, '-c1', '-dont_append_source'],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        },
      )
      let stdout = ''
      let stderr = ''
      child.stdout?.setEncoding('utf8').on('data', (text: string) => {
        stdout = (stdout + text).slice(-4096)
      })
      child.stderr?.setEncoding('utf8').on('data', (text: string) => {
        stderr = (stderr + text).slice(-4096)
      })
      child.once('error', reject)
      child.once('close', (exitCode) =>
        resolve({ exitCode, diagnostics: `${stdout}\n${stderr}` }),
      )
    },
  )

export const convertToMobi = async (config: Config, htmlPath: string) => {
  if (!(await isExist(htmlPath)))
    throw new Error(`html source not found: '${htmlPath}'`)

  const basename = getBasename(htmlPath)
  const mobiPath = join(config.temp, `${basename}.mobi`)
  await rm(mobiPath, { force: true })
  const { exitCode, diagnostics } = await runKindlegen(
    config.kindlegen,
    htmlPath,
  )
  const lines = diagnostics
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean)
  const detail =
    lines.findLast((line) => /^(?:error|fatal)\b/i.test(line)) ?? lines.at(-1)
  const detailSuffix = detail ? ` · ${detail}` : ''
  if (exitCode !== 0 && exitCode !== 1)
    throw new Error(
      `kindlegen failed for '${basename}.html' (exit ${exitCode ?? 'signal'})${detailSuffix}`,
    )

  const output = (await isExist(mobiPath)) && (await stat(mobiPath))
  if (!output || !output.isFile() || output.size === 0)
    throw new Error(
      `kindlegen produced no MOBI for '${basename}.html'${detailSuffix}`,
    )

  for (const line of lines) {
    if (/^warning\b/i.test(line) && !line.includes('W14016'))
      console.warn(`! ${basename}.mobi · ${line}`)
  }

  return mobiPath
}
