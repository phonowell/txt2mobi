import { basename } from 'node:path'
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
  images?: string[],
) => {
  const imagePaths = images ?? sortByBasename(await listImages(source))
  if (!imagePaths.length) return null

  const htmlElements = await runConcurrent(
    IMAGE_CONCURRENCY,
    imagePaths.map((imagePath) => () => buildImageHtml(config, imagePath)),
  )

  return writeHtml(config.temp, basename(source), htmlElements.join('\n'))
}
