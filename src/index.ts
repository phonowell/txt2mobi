#!/usr/bin/env node

import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { loadConfig } from './core/config.js'
import { convertBooks } from './core/converter.js'
import { removeOrphaned } from './utils/file.orphan.js'
import { validateEnv } from './utils/kindle.js'

const reportError = (error: unknown) => {
  if (error instanceof AggregateError && error.errors.length) {
    for (const cause of error.errors) reportError(cause)
    return
  }
  const message = error instanceof Error ? error.message : String(error)
  console.error(`✗ ${message.replace(/\s*[\r\n]+\s*/g, ' ')}`)
}

const main = async () => {
  const config = await loadConfig()
  await validateEnv(config)

  await mkdir(config.temp, { recursive: true })
  const temp = await mkdtemp(join(config.temp, 'run-'))
  const summary: string[] = []
  try {
    const { expected, synced, existing, empty, errors } = await convertBooks({
      ...config,
      temp,
    })
    summary.push(`已同步 ${synced}`, `已存在 ${existing}`)
    if (empty) summary.push(`无内容 ${empty}`)
    if (errors.length) {
      process.exitCode = 1
      for (const error of errors) reportError(error)
      summary.push(`错误 ${errors.length}`)
    } else {
      const removed = await removeOrphaned(config, expected)
      if (removed) summary.push(`清理 ${removed} 项`)
    }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
  console.log(`${process.exitCode ? '✗' : '✓'} ${summary.join(' · ')}`)
}

try {
  await main()
} catch (error) {
  process.exitCode = 1
  reportError(error)
}
