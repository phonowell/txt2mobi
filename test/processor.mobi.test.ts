import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { convertToMobi } from '../src/core/processor.mobi.js'

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }))
vi.mock('node:child_process', () => ({ spawn }))

const config = {
  documents: '',
  kindlegen: '/bin/kindlegen',
  mangaMaxWidth: 1280,
  mangaQuality: 80,
  mangaStorage: '',
  novelFileSize: 2,
  novelStorage: '',
  temp: '',
}

beforeEach(async () => {
  config.temp = await mkdtemp(join(tmpdir(), 'txt2mobi-mobi-'))
  spawn.mockReset()
})

afterEach(async () => {
  await rm(config.temp, { recursive: true, force: true })
})

describe('convertToMobi', () => {
  it('HTML 缺失时跳过转换并报错', async () => {
    await expect(
      convertToMobi(config, join(config.temp, 'story.html')),
    ).rejects.toThrow('html source not found')
    expect(spawn).not.toHaveBeenCalled()
  })

  it.each([0, 1])(
    '退出码为 %s 且没有新产物时拒绝上次残留的 MOBI',
    async (code) => {
      const html = join(config.temp, 'story.html')
      await writeFile(html, '<p>Text</p>')
      await writeFile(join(config.temp, 'story.mobi'), 'stale')
      spawn.mockImplementation(() => {
        const child = new EventEmitter()
        queueMicrotask(() => child.emit('close', code))
        return child
      })
      await expect(convertToMobi(config, html)).rejects.toThrow(
        'produced no MOBI',
      )
    },
  )

  it('失败时保留 kindlegen 的错误行', async () => {
    const html = join(config.temp, 'story.html')
    await writeFile(html, '<p>Text</p>')
    spawn.mockImplementation(() => {
      const stdout = new PassThrough()
      const child = Object.assign(new EventEmitter(), { stdout })
      queueMicrotask(() => {
        stdout.end(
          'Error(prcgen): input rejected\r\nInfo(prcgen): build finished\n',
        )
        child.emit('close', 2)
      })
      return child
    })
    await expect(convertToMobi(config, html)).rejects.toThrow(
      "kindlegen failed for 'story.html' (exit 2) · Error(prcgen): input rejected",
    )
  })
})
