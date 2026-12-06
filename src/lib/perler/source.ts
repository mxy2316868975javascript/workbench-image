/** 图片输入：上传校验、统一归一化、解码成可复用的工作画布。 */

import { AppError } from '../errors.ts'
import { loadImage } from '../image-data.ts'
import { prepareImageFile } from '../image-file.ts'

const STORED_MAX_EDGE = 2048
const WORK_MAX_EDGE = 1536

export interface PerlerWorkImage {
  /** 供像素采样和对比页绘制 */
  canvas: HTMLCanvasElement
  imageData: ImageData
  width: number
  height: number
}

export interface PreparedPerlerFile {
  blob: Blob
  mime: string
  width: number
  height: number
  fileName: string
  work: PerlerWorkImage
}

async function decodeBitmap(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' })
    } catch {
      // Safari 旧版本对 options 支持不完整，走 <img> 兜底
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    return await loadImage(url)
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
}

function drawWorkCanvas(source: ImageBitmap | HTMLImageElement): PerlerWorkImage {
  const rawWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const rawHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height
  if (!rawWidth || !rawHeight) {
    throw new AppError({ kind: 'validation', message: '图片尺寸无效，换一张试试' })
  }

  const scale = Math.min(1, WORK_MAX_EDGE / Math.max(rawWidth, rawHeight))
  const width = Math.max(1, Math.round(rawWidth * scale))
  const height = Math.max(1, Math.round(rawHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) {
    throw new AppError({ kind: 'unknown', message: '当前浏览器不支持 Canvas' })
  }

  // 先铺白底，透明 PNG 转成拼豆时不会出现黑洞
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(source, 0, 0, width, height)
  const imageData = context.getImageData(0, 0, width, height)
  return { canvas, imageData, width, height }
}

/** 从已归一化的 Blob 还原工作图；作品历史打开时走这条。 */
export async function decodePerlerBlob(blob: Blob): Promise<PerlerWorkImage> {
  const source = await decodeBitmap(blob)
  try {
    return drawWorkCanvas(source)
  } finally {
    if (!(source instanceof HTMLImageElement)) source.close()
  }
}

/**
 * 上传入口：压到最长边 2048 的 WebP 入库，再生成最长边 1536 的工作画布。
 * 存归一化副本而不是原始文件，避免几十个作品把 IndexedDB 配额吃满。
 */
export async function preparePerlerFile(file: File): Promise<PreparedPerlerFile> {
  const prepared = await prepareImageFile(file, { maxEdge: STORED_MAX_EDGE, quality: 0.92 })
  const work = await decodePerlerBlob(prepared.blob)
  return {
    blob: prepared.blob,
    mime: prepared.mime,
    width: prepared.width,
    height: prepared.height,
    fileName: file.name,
    work,
  }
}
