import { basename } from 'node:path'
import { prepareVolume } from '../utils/kindle.js'
import { digest, fileDigest, type Manifest } from '../utils/manifest.js'
import { listImages } from '../utils/sources.js'
import { runConcurrent } from 'fire-keeper'
import { Jimp } from 'jimp'
import { sortByBasename, writeHtml } from '../utils/format.js'
import type { Config } from './config.js'

const IMAGE_CONCURRENCY = 5

const buildImageHtml = async (config: Config, imagePath: string) => {
  const image = await Jimp.read(imagePath)
  if (image.width > image.height) image.rotate(90)
  if (image.width > config.mangaMaxWidth)
    image.resize({ w: config.mangaMaxWidth })

  image.greyscale()

  const buffer = await image.getBuffer('image/jpeg', {
    quality: config.mangaQuality,
  })

  return `<p><img alt='' src='data:image/jpeg;base64,${buffer.toString('base64')}'></p>`
}

export const processImages = async (
  config: Config,
  source: string,
  manifest: Manifest,
) => {
  const images = sortByBasename(await listImages(source))
  if (!images.length) return 'empty' as const

  const pages = []
  for (const image of images) pages.push(await fileDigest(image))
  const input = digest(
    JSON.stringify([config.mangaMaxWidth, config.mangaQuality, pages]),
  )
  const name = basename(source)
  return prepareVolume(config, manifest, name, input, async () => {
    const html = await runConcurrent(
      IMAGE_CONCURRENCY,
      images.map((path) => () => buildImageHtml(config, path)),
    )
    return writeHtml(config.temp, name, html.join('\n'))
  })
}
