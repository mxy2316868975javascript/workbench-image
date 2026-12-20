/** 生成图底部落款：红色粗体「原创作者：{全局署名}」，右对齐在浅色落款带内，无胶囊底。 */
import { AppError } from '../errors.ts'
import { QUOTE_CARD_FOOTER_COLOR, quoteCardFooterArea } from './quote-card-frame.ts'

export interface SignatureBitmap {
  width: number
  height: number
  close?: () => void
}

export interface SignatureCanvasContext {
  font: string
  fillStyle: unknown
  textAlign: string
  textBaseline: string
  save(): void
  restore(): void
  measureText(text: string): { width: number }
  fillText(text: string, x: number, y: number): void
  fillRect(x: number, y: number, width: number, height: number): void
  beginPath?(): void
  roundRect?(x: number, y: number, width: number, height: number, radii: number | number[]): void
  fill?(): void
  drawImage(image: SignatureBitmap, dx: number, dy: number, width: number, height: number): void
}

export interface SignatureCanvas {
  getContext(type: '2d'): SignatureCanvasContext | null
  toDataURL(type?: string, quality?: number): string
}

export interface SignatureRuntime {
  decode(dataUrl: string): Promise<SignatureBitmap>
  createCanvas(width: number, height: number): SignatureCanvas
}

export interface SignatureLayout {
  text: string
  x: number
  y: number
  width: number
  height: number
  fontSize: number
}

const SIGNATURE_MAX_LENGTH = 40
const SIGNATURE_MIN_FONT_SIZE = 14
const SIGNATURE_COLOR = '#c9302b'

function signatureFont(size: number): string {
  return `700 ${size}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, -apple-system, sans-serif`
}

export function normalizeSignature(rawSignature: string): string {
  const withoutPrefix = rawSignature
    .trim()
    .replace(/^(?:原创作者\s*[：:]\s*)+/u, '')
    .trim()
  return Array.from(withoutPrefix).slice(0, SIGNATURE_MAX_LENGTH).join('').trim()
}

/** 把全局配置署名转成最终落款文本；空配置不显示落款。 */
export function formatSignatureText(rawSignature: string): string {
  const signature = normalizeSignature(rawSignature)
  return signature ? `原创作者：${signature}` : ''
}

/** 在浅色落款带内右对齐绘制红色粗体落款，不使用胶囊底。 */
export function drawSignatureOverlay(
  context: SignatureCanvasContext,
  width: number,
  height: number,
  rawSignature: string,
  paintFooter = true,
): SignatureLayout | null {
  const signature = formatSignatureText(rawSignature)
  if (!signature || width <= 0 || height <= 0) return null

  const footer = quoteCardFooterArea(width, height)
  const margin = Math.max(12, Math.round(width * 0.03))
  const right = width - margin
  const centerY = footer.y + footer.height / 2
  const baseFontSize = Math.max(18, Math.round(width * 0.03))
  const maxTextWidth = width - margin * 2
  if (maxTextWidth <= 0) return null

  let fontSize = baseFontSize
  let display = signature
  context.font = signatureFont(fontSize)
  let textWidth = context.measureText(display).width
  while (textWidth > maxTextWidth && fontSize > SIGNATURE_MIN_FONT_SIZE) {
    fontSize -= 1
    context.font = signatureFont(fontSize)
    textWidth = context.measureText(display).width
  }
  if (textWidth > maxTextWidth) {
    const chars = Array.from(display)
    while (chars.length > 1) {
      chars.pop()
      display = `${chars.join('').trimEnd()}…`
      textWidth = context.measureText(display).width
      if (textWidth <= maxTextWidth) break
    }
  }

  context.save()
  if (paintFooter) {
    context.fillStyle = QUOTE_CARD_FOOTER_COLOR
    context.fillRect(footer.x, footer.y, footer.width, footer.height)
  }
  context.font = signatureFont(fontSize)
  context.fillStyle = SIGNATURE_COLOR
  context.textAlign = 'right'
  context.textBaseline = 'middle'
  context.fillText(display, right, centerY + 0.5)
  context.restore()

  return {
    text: display,
    x: right - textWidth,
    y: centerY - fontSize / 2,
    width: textWidth,
    height: fontSize,
    fontSize,
  }
}

/** 检测 OCR 的额外文字里是否已有模型自行画出的配置署名，避免后期叠加形成双署名。 */
export function findSignatureMentions(lines: string[], rawSignature: string): string[] {
  const signature = normalizeSignature(rawSignature)
  const key = signature.replace(/^@+/, '').replace(/\s+/g, '').toLowerCase()
  if (!key) return []
  const hits = lines.filter((raw) => {
    const line = raw
      .trim()
      .replace(/^@+/, '')
      .replace(/[。.!！?？]+$/, '')
    const compactLine = line.replace(/\s+/g, '').toLowerCase()
    return key.length >= 2 ? compactLine.includes(key) : line.toLowerCase() === key
  })
  return [...new Set(hits)]
}

const browserSignatureRuntime: SignatureRuntime = {
  async decode(dataUrl: string): Promise<SignatureBitmap> {
    const response = await fetch(dataUrl)
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) {
      throw new AppError({ kind: 'validation', message: '生成图不是有效图片' })
    }
    return createImageBitmap(blob)
  },
  createCanvas(width: number, height: number): SignatureCanvas {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas as unknown as SignatureCanvas
  },
}

export interface SignatureApplyOptions {
  /** 金句卡边框后处理已经绘制好落款带时传 false，避免擦掉边框/角花。 */
  paintFooter?: boolean
}

/** 对最终成图叠加全局落款；空配置原样返回，失败明确抛错。 */
export async function applyImageSignature(
  dataUrl: string,
  rawSignature: string,
  runtime: SignatureRuntime = browserSignatureRuntime,
  options: SignatureApplyOptions = {},
): Promise<string> {
  const signature = normalizeSignature(rawSignature)
  if (!signature) return dataUrl
  try {
    const bitmap = await runtime.decode(dataUrl)
    try {
      if (bitmap.width <= 0 || bitmap.height <= 0) {
        throw new AppError({ kind: 'validation', message: '生成图尺寸无效' })
      }
      const canvas = runtime.createCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')
      if (!context) {
        throw new AppError({ kind: 'validation', message: '浏览器无法创建署名画布' })
      }
      context.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height)
      const layout = drawSignatureOverlay(
        context,
        bitmap.width,
        bitmap.height,
        signature,
        options.paintFooter !== false,
      )
      if (!layout) {
        throw new AppError({ kind: 'validation', message: '无法计算署名位置' })
      }
      return canvas.toDataURL('image/png')
    } finally {
      bitmap.close?.()
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({
      kind: 'validation',
      message: '生成图叠加署名失败，请重新生成',
      cause: error,
    })
  }
}
