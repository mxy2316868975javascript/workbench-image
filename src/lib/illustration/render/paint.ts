/**
 * Canvas 绘制层：把 DrawOp 画到 2D 上下文。
 * 文字全部用 fillText，不拼 HTML/SVG，用户文案不会被当成标记解析。
 */
import type { DrawOp } from './ops'

export type DrawableImage = ImageBitmap | HTMLImageElement

export type ImageResolver = (key: string) => Promise<DrawableImage | null>

export interface PaintOptions {
  resolveImage?: ImageResolver
  /** 预览缩放；导出固定 1 */
  scale?: number
  fontFamily?: string
}

type Any2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function drawPath(ctx: Any2DContext, op: Extract<DrawOp, { type: 'path' }>): void {
  const path = new Path2D(op.d)
  ctx.save()
  ctx.translate((op.x ?? 0) + (op.dx ?? 0), (op.y ?? 0) + (op.dy ?? 0))
  const scale = op.s ?? 1
  ctx.scale(scale, scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (op.fill) {
    ctx.globalAlpha = (op.alpha ?? 1) * (op.fillOpacity ?? 1)
    ctx.fillStyle = op.fill
    ctx.fill(path)
  }
  if (op.stroke) {
    ctx.globalAlpha = op.alpha ?? 1
    ctx.strokeStyle = op.stroke
    ctx.lineWidth = op.width ?? 4
    ctx.stroke(path)
  }
  ctx.restore()
}

function drawText(ctx: Any2DContext, op: Extract<DrawOp, { type: 'text' }>): void {
  if (!op.text) return
  ctx.save()
  ctx.fillStyle = op.color
  ctx.font = `${op.weight} ${op.size}px ${op.fontFamily}`
  ctx.textBaseline = op.baseline ?? 'top'
  if (op.align) ctx.textAlign = op.align
  if (op.rotate) {
    ctx.translate(op.x, op.y)
    ctx.rotate((op.rotate * Math.PI) / 180)
    ctx.fillText(op.text, 0, 0)
  } else {
    ctx.fillText(op.text, op.x, op.y)
  }
  ctx.restore()
}

function imageRect(
  imageWidth: number,
  imageHeight: number,
  target: { x: number; y: number; w: number; h: number },
  fit: 'contain' | 'cover',
): { x: number; y: number; w: number; h: number } {
  if (imageWidth <= 0 || imageHeight <= 0) return target
  const scale =
    fit === 'cover'
      ? Math.max(target.w / imageWidth, target.h / imageHeight)
      : Math.min(target.w / imageWidth, target.h / imageHeight)
  const w = imageWidth * scale
  const h = imageHeight * scale
  return {
    x: target.x + (target.w - w) / 2,
    y: target.y + (target.h - h) / 2,
    w,
    h,
  }
}

type ProcessedCanvas = HTMLCanvasElement | OffscreenCanvas

function createProcessedCanvas(width: number, height: number): ProcessedCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  }
  throw new Error('当前环境不支持 Canvas')
}

function parseHexColor(value: string): [number, number, number] | null {
  const match = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!match) return null
  let hex = match[1]
  if (hex.length === 3) hex = hex.split('').map((char) => `${char}${char}`).join('')
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ]
}

const keyedImageCache = new WeakMap<DrawableImage, Map<string, ProcessedCanvas>>()

/**
 * 把接近目标纸色的像素抠成透明。
 * image-2.6 返回的纸底/白底与母版不完全一致，直接叠上去会出现矩形接缝。
 */
function keyOutImage(
  image: DrawableImage,
  rect: { w: number; h: number },
  paperColor: string,
): ProcessedCanvas {
  const cacheKey = `${Math.round(rect.w)}x${Math.round(rect.h)}|${paperColor}|${image.width}x${image.height}`
  const cached = keyedImageCache.get(image)?.get(cacheKey)
  if (cached) return cached

  const width = Math.max(1, Math.round(rect.w))
  const height = Math.max(1, Math.round(rect.h))
  const canvas = createProcessedCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null
  const paper = parseHexColor(paperColor)
  if (!ctx || !paper) return canvas
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(image, 0, 0, width, height)
  const frame = ctx.getImageData(0, 0, width, height)
  const data = frame.data
  const [pr, pg, pb] = paper
  for (let index = 0; index < data.length; index += 4) {
    const dr = data[index] - pr
    const dg = data[index + 1] - pg
    const db = data[index + 2] - pb
    const distance = Math.sqrt(dr * dr + dg * dg + db * db)
    if (distance <= 20) {
      data[index + 3] = 0
    } else if (distance <= 48) {
      data[index + 3] = Math.round(data[index + 3] * ((distance - 20) / 28))
    }
  }
  ctx.putImageData(frame, 0, 0)
  const perImage = keyedImageCache.get(image) ?? new Map<string, ProcessedCanvas>()
  perImage.set(cacheKey, canvas)
  keyedImageCache.set(image, perImage)
  return canvas
}

async function drawImage(
  ctx: Any2DContext,
  op: Extract<DrawOp, { type: 'image' }>,
  options: PaintOptions,
): Promise<void> {
  if (!options.resolveImage) return
  const image = await options.resolveImage(op.key)
  if (!image) return
  const width = 'naturalWidth' in image ? image.naturalWidth : image.width
  const height = 'naturalHeight' in image ? image.naturalHeight : image.height
  const rect = imageRect(width, height, op, op.fit)
  const source: CanvasImageSource =
    op.keyOutBackground && op.paperColor
      ? (keyOutImage(image, rect, op.paperColor) as unknown as CanvasImageSource)
      : image
  ctx.save()
  if (op.fit === 'cover') {
    ctx.beginPath()
    ctx.rect(op.x, op.y, op.w, op.h)
    ctx.clip()
  }
  if (op.multiply) ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h)
  ctx.restore()
}

function drawStamp(
  ctx: Any2DContext,
  op: Extract<DrawOp, { type: 'stamp' }>,
  options: PaintOptions,
): void {
  ctx.save()
  ctx.translate(op.x, op.y)
  ctx.rotate((op.rotate * Math.PI) / 180)
  ctx.strokeStyle = op.color
  ctx.lineWidth = 4
  const x = -op.width / 2
  const y = -op.height / 2
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(x, y, op.width, op.height, 6)
    ctx.stroke()
  } else {
    ctx.strokeRect(x, y, op.width, op.height)
  }
  ctx.fillStyle = op.color
  ctx.font = `500 ${op.textSize}px ${op.fontFamily ?? options.fontFamily ?? 'sans-serif'}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(op.text, 0, 2)
  ctx.restore()
}

export async function paintOps(
  ctx: Any2DContext,
  ops: DrawOp[],
  options: PaintOptions = {},
): Promise<void> {
  const scale = options.scale ?? 1
  ctx.save()
  ctx.scale(scale, scale)
  for (const op of ops) {
    switch (op.type) {
      case 'rect':
        ctx.save()
        ctx.globalAlpha = op.alpha ?? 1
        if (op.fill) {
          ctx.fillStyle = op.fill
          ctx.fillRect(op.x, op.y, op.w, op.h)
        }
        if (op.stroke) {
          ctx.strokeStyle = op.stroke
          ctx.lineWidth = op.lineWidth ?? 4
          ctx.strokeRect(op.x, op.y, op.w, op.h)
        }
        ctx.restore()
        break
      case 'path':
        drawPath(ctx, op)
        break
      case 'text':
        drawText(ctx, op)
        break
      case 'image':
        await drawImage(ctx, op, options)
        break
      case 'stamp':
        drawStamp(ctx, op, options)
        break
    }
  }
  ctx.restore()
}

/** 导出前等字体就绪；没有 document 的环境直接跳过。 */
export async function ensureFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.ready) return
  try {
    await document.fonts.ready
  } catch {
    /* 字体加载失败时用回退字体继续 */
  }
}
