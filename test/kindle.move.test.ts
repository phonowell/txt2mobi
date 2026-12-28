import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { moveToKindle } from '../src/utils/kindle.js'

let root: string
const config = {
  kindlegen: '',
  documents: '',
  temp: '',
  mangaStorage: '',
  novelStorage: '',
  mangaMaxWidth: 1280,
  mangaQuality: 80,
  novelFileSize: 4,
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'txt2mobi-copy-'))
  config.documents = join(root, 'documents')
  await mkdir(config.documents)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('moveToKindle', () => {
  it('按字面路径复制且只留下最终文件', async () => {
    const name = 'Book[1].mobi'
    const source = join(root, name)
    await writeFile(source, 'mobi')
    await writeFile(join(root, 'Book1.mobi'), 'other')

    await moveToKindle(config, source)

    expect(await readdir(config.documents)).toEqual([name])
    expect(await readFile(join(config.documents, name), 'utf8')).toBe('mobi')
  })

  it('发布失败时删除暂存文件并保留已有目标', async () => {
    const name = 'Book.mobi'
    const source = join(root, name)
    await writeFile(source, 'mobi')
    await mkdir(join(config.documents, name))

    await expect(moveToKindle(config, source)).rejects.toMatchObject({
      message: expect.stringContaining('未受管理'),
    })

    expect(await readdir(config.documents)).toEqual([name])
    expect(await readdir(join(config.documents, name))).toEqual([])
  })
})
