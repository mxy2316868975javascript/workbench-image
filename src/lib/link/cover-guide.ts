/** 封面版式骨架与最终合成：程序画骨架给生图模型定版式，再程序 overlay 精确文字。 */
import { AppError } from '../errors.ts'
import type { CoverSpec, CoverSpecBox, CoverSpecText } from './cover-spec.ts'
import { XHS_PUBLISH_SPEC } from './publish-spec.ts'

export interface CoverBitmap {
  width: number
  height: number
  close?: () => void
}

export interface CoverCanvasContext {
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  globalAlpha: number
  globalCompositeOperation?: string
  imageSmoothingEnabled?: boolean
  imageSmoothingQuality?: 'low' | 'medium' | 'high'
  font: string
  textAlign: 'left' | 'center' | 'right'
  textBaseline: 'top' | 'middle' | 'bottom' | 'alphabetic' | 'hanging' | 'ideographic'
  save(): void
  restore(): void
  fillRect(x: number, y: number, width: number, height: number): void
  strokeRect(x: number, y: number, width: number, height: number): void
  clearRect(x: number, y: number, width: number, height: number): void
  beginPath(): void
  closePath?(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void
  ellipse?(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void
  roundRect?(x: number, y: number, width: number, height: number, radius: number): void
  rect(x: number, y: number, width: number, height: number): void
  clip?(): void
  stroke(): void
  fill(): void
  setLineDash?(segments: number[]): void
  fillText(text: string, x: number, y: number): void
  strokeText?(text: string, x: number, y: number): void
  measureText(text: string): { width: number }
  drawImage(image: CanvasImageSource, dx: number, dy: number, dw: number, dh: number): void
}

export interface CoverCanvas {
  getContext(type: '2d'): CoverCanvasContext | null
  toDataURL(type?: string, quality?: number): string
}

export interface CoverCanvasRuntime {
  decode(dataUrl: string): Promise<CoverBitmap>
  createCanvas(width: number, height: number): CoverCanvas
  /** 透明 PNG 不可用时，从浅色纯背景中抠出人物 */
  removeBackground?(bitmap: CoverBitmap): Promise<CoverBitmap>
}

const browserCoverCanvasRuntime: CoverCanvasRuntime = {
  async decode(dataUrl: string): Promise<CoverBitmap> {
    const response = await fetch(dataUrl)
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) {
      throw new AppError({ kind: 'validation', message: '封面生成结果不是有效图片' })
    }
    return createImageBitmap(blob)
  },
  createCanvas(width: number, height: number): CoverCanvas {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas as unknown as CoverCanvas
  },
  async removeBackground(bitmap: CoverBitmap): Promise<CoverBitmap> {
    const width = bitmap.width
    const height = bitmap.height
    if (width <= 0 || height <= 0) return bitmap
    try {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return bitmap
      context.drawImage(bitmap as unknown as CanvasImageSource, 0, 0)
      const image = context.getImageData(0, 0, width, height)
      const data = image.data
      const cornerIndexes = [0, (width - 1) * 4, (height - 1) * width * 4, (height * width - 1) * 4]
      if (cornerIndexes.every((index) => (data[index + 3] ?? 0) < 16)) {
        // 已经是透明背景，无需抠图
        return bitmap
      }
      const samples: Array<[number, number]> = [
        [0, 0],
        [width - 1, 0],
        [0, height - 1],
        [width - 1, height - 1],
        [Math.floor(width / 2), 0],
        [0, Math.floor(height / 2)],
      ]
      let red = 0
      let green = 0
      let blue = 0
      let count = 0
      for (const [sx, sy] of samples) {
        const index = (sy * width + sx) * 4
        if ((data[index + 3] ?? 0) < 16) continue
        red += data[index] ?? 0
        green += data[index + 1] ?? 0
        blue += data[index + 2] ?? 0
        count += 1
      }
      if (count === 0) return bitmap
      const br = red / count
      const bg = green / count
      const bb = blue / count
      const brightness = 0.299 * br + 0.587 * bg + 0.114 * bb
      if (brightness < 170) return bitmap
      const tolerance = 48
      const matchBackground = (index: number): boolean => {
        if ((data[index + 3] ?? 0) === 0) return false
        const r = data[index] ?? 0
        const g = data[index + 1] ?? 0
        const b = data[index + 2] ?? 0
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        return Math.abs(r - br) < tolerance && Math.abs(g - bg) < tolerance && Math.abs(b - bb) < tolerance && lum > 150
      }
      const total = width * height
      const visited = new Uint8Array(total)
      const queue = new Int32Array(total)
      let head = 0
      let tail = 0
      const push = (x: number, y: number) => {
        const pixel = y * width + x
        if (visited[pixel]) return
        const index = pixel * 4
        if (!matchBackground(index)) {
          visited[pixel] = 1
          return
        }
        visited[pixel] = 1
        data[index + 3] = 0
        queue[tail] = pixel
        tail += 1
      }
      for (let x = 0; x < width; x += 1) {
        push(x, 0)
        push(x, height - 1)
      }
      for (let y = 1; y < height - 1; y += 1) {
        push(0, y)
        push(width - 1, y)
      }
      while (head < tail) {
        const pixel = queue[head] ?? 0
        head += 1
        const x = pixel % width
        const y = Math.floor(pixel / width)
        if (x > 0) push(x - 1, y)
        if (x < width - 1) push(x + 1, y)
        if (y > 0) push(x, y - 1)
        if (y < height - 1) push(x, y + 1)
      }
      // 向内轻腐蚀 2px 浅色抗锯齿边，去掉白底残留的光晕与杂色噪点
      for (let pass = 0; pass < 2; pass += 1) {
        const fringe: number[] = []
        for (let y = 1; y < height - 1; y += 1) {
          for (let x = 1; x < width - 1; x += 1) {
            const index = (y * width + x) * 4
            if ((data[index + 3] ?? 0) === 0) continue
            const neighbors = [index - 4, index + 4, index - width * 4, index + width * 4]
            if (neighbors.every((neighbor) => (data[neighbor + 3] ?? 0) > 0)) continue
            const r = data[index] ?? 0
            const g = data[index + 1] ?? 0
            const b = data[index + 2] ?? 0
            const max = Math.max(r, g, b)
            const min = Math.min(r, g, b)
            const lum = 0.299 * r + 0.587 * g + 0.114 * b
            if (lum > 120 && max - min < 45) fringe.push(index)
          }
        }
        if (fringe.length === 0) break
        for (const index of fringe) data[index + 3] = 0
      }
      context.putImageData(image, 0, 0)
      return await createImageBitmap(canvas)
    } catch {
      return bitmap
    }
  },
}

export interface CoverPixelBox {
  x: number
  y: number
  width: number
  height: number
}

export interface CoverGuideShapes {
  width: number
  height: number
  zones: CoverPixelBox[]
  characters: CoverPixelBox[]
  elements: CoverPixelBox[]
  texts: CoverPixelBox[]
}

/** 把归一化 box 映射到像素区域，防止越界。 */
export function toPixelBox(box: CoverSpecBox, width: number, height: number): CoverPixelBox {
  const x = Math.round(Math.min(1, Math.max(0, box.x)) * width)
  const y = Math.round(Math.min(1, Math.max(0, box.y)) * height)
  const right = Math.round(Math.min(1, Math.max(0, box.x + box.width)) * width)
  const bottom = Math.round(Math.min(1, Math.max(0, box.y + box.height)) * height)
  return {
    x,
    y,
    width: Math.max(2, right - x),
    height: Math.max(2, bottom - y),
  }
}

export function coverGuideShapes(
  spec: CoverSpec,
  width = XHS_PUBLISH_SPEC.outputWidth,
  height = XHS_PUBLISH_SPEC.outputHeight,
): CoverGuideShapes {
  return {
    width,
    height,
    zones: spec.zones.map((zone) => toPixelBox(zone.box, width, height)),
    characters: spec.characters.map((character) => toPixelBox(character.box, width, height)),
    elements: spec.elements.flatMap((element) => (element.box ? [toPixelBox(element.box, width, height)] : [])),
    texts: spec.texts.map((text) => toPixelBox(text.box, width, height)),
  }
}

function enableHighQualitySmoothing(context: CoverCanvasContext) {
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
}

function drawImageCover(
  context: CoverCanvasContext,
  image: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  box: CoverPixelBox,
) {
  if (sourceWidth <= 0 || sourceHeight <= 0) return
  const scale = Math.max(box.width / sourceWidth, box.height / sourceHeight)
  const drawWidth = sourceWidth * scale
  const drawHeight = sourceHeight * scale
  const dx = box.x + (box.width - drawWidth) / 2
  const dy = box.y + (box.height - drawHeight) / 2
  context.drawImage(image, dx, dy, drawWidth, drawHeight)
}

function drawRounded(context: CoverCanvasContext, x: number, y: number, width: number, height: number, radius: number) {
  if (context.roundRect) {
    context.beginPath()
    context.roundRect(x, y, width, height, Math.max(0, radius))
    return
  }
  context.beginPath()
  context.rect(x, y, width, height)
}

function drawSilhouette(context: CoverCanvasContext, box: CoverPixelBox, index: number) {
  const alpha = [0.22, 0.27, 0.2, 0.25][index % 4] ?? 0.22
  const colors = ['#6d5a45', '#4c5c68', '#7b4f45', '#55604c', '#6c566d']
  const color = colors[index % colors.length] ?? '#6d5a45'
  context.save()
  context.globalAlpha = alpha
  context.fillStyle = color
  context.strokeStyle = 'rgba(40, 34, 28, 0.42)'
  context.lineWidth = 2
  const headRadius = Math.min(box.width, box.height) * 0.16
  const cx = box.x + box.width / 2
  const headCy = box.y + box.height * 0.2
  context.beginPath()
  context.arc(cx, headCy, Math.max(6, headRadius), 0, Math.PI * 2)
  context.fill()
  const bodyTop = headCy + headRadius * 0.7
  const bodyWidth = box.width * 0.58
  const bodyHeight = Math.max(8, box.y + box.height - bodyTop)
  drawRounded(context, cx - bodyWidth / 2, bodyTop, bodyWidth, bodyHeight, bodyWidth * 0.32)
  context.fill()
  context.restore()
}

/** 画版式骨架图：只输出分区/站位/留白框，不包含原图像素和任何文字。 */
export function drawCoverGuide(
  spec: CoverSpec,
  runtime: CoverCanvasRuntime = browserCoverCanvasRuntime,
  width = XHS_PUBLISH_SPEC.outputWidth,
  height = XHS_PUBLISH_SPEC.outputHeight,
): string {
  const canvas = runtime.createCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new AppError({ kind: 'validation', message: '浏览器无法创建封面骨架画布' })
  const shapes = coverGuideShapes(spec, width, height)
  context.fillStyle = '#F7F1E6'
  context.fillRect(0, 0, width, height)

  // 淡淡的分区色块与外框
  context.save()
  context.setLineDash?.([10, 8])
  shapes.zones.forEach((box, index) => {
    context.globalAlpha = 0.1 + (index % 3) * 0.025
    context.fillStyle = ['#c9b08a', '#a8b4b8', '#c7a9a3'][index % 3] ?? '#c9b08a'
    drawRounded(context, box.x, box.y, box.width, box.height, Math.min(24, box.width * 0.08))
    context.fill()
    context.globalAlpha = 0.45
    context.strokeStyle = '#7a6a58'
    context.lineWidth = 2
    drawRounded(context, box.x, box.y, box.width, box.height, Math.min(24, box.width * 0.08))
    context.stroke()
  })
  context.restore()

  // 元素占位框
  context.save()
  context.setLineDash?.([6, 5])
  shapes.elements.forEach((box, index) => {
    context.globalAlpha = 0.32
    context.strokeStyle = ['#6f8b78', '#8a7a5f', '#7c6a8d', '#5f7f8f'][index % 4] ?? '#7a6a58'
    context.lineWidth = 2
    drawRounded(context, box.x, box.y, box.width, box.height, Math.min(14, box.width * 0.1))
    context.stroke()
    context.globalAlpha = 0.06
    context.fillStyle = context.strokeStyle
    context.fill()
  })
  context.restore()

  // 人物站位剪影
  shapes.characters.forEach((box, index) => {
    drawSilhouette(context, box, index)
  })

  return canvas.toDataURL('image/png')
}

const SANS_FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif'
const SERIF_FONT = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif'
const KAI_FONT = '"Xingkai SC", "STXingkai", "Kaiti SC", "STKaiti", "KaiTi", "Noto Serif SC", serif'
const ENGLISH_SERIF = 'Georgia, "Times New Roman", "Songti SC", serif'
const SYMBOL_FONT = '"Apple Symbols", "Segoe UI Symbol", "Noto Sans Symbols 2", "Noto Sans Symbols", serif'

function fontFamilyOf(text: CoverSpecText): string {
  if (text.fontStyle === 'symbol') return SYMBOL_FONT
  if (text.fontStyle === 'sans') return SANS_FONT
  if (text.fontStyle === 'kai') return KAI_FONT
  if (text.fontStyle === 'serif') return SERIF_FONT
  if (text.fontStyle === 'song') return SERIF_FONT
  return /[\u4e00-\u9fa5]/.test(text.text) ? SERIF_FONT : ENGLISH_SERIF
}

function cssColor(raw: string, fallback: string): string {
  const value = raw.trim()
  if (!value) return fallback
  if (/^#[0-9a-f]{3,8}$/i.test(value)) return value
  if (/^rgba?\([\d\s.,%]+\)$/i.test(value)) return value
  const named: Record<string, string> = {
    黑: '#1b1a17',
    黑色: '#1b1a17',
    墨黑: '#1b1a17',
    白: '#fffdf7',
    白色: '#fffdf7',
    红: '#c9302b',
    红色: '#c9302b',
    朱红: '#c9302b',
    金: '#b38a3e',
    金色: '#b38a3e',
    棕: '#5b4634',
    棕色: '#5b4634',
    black: '#1b1a17',
    white: '#fffdf7',
    red: '#c9302b',
    gold: '#b38a3e',
    brown: '#5b4634',
  }
  return named[value.toLowerCase()] ?? named[value] ?? fallback
}

function fontString(weight: 'normal' | 'bold', size: number, family: string): string {
  return `${weight === 'bold' ? '700' : '500'} ${size}px ${family}`
}

function fitHorizontalFontSize(
  context: CoverCanvasContext,
  text: string,
  box: CoverPixelBox,
  weight: 'normal' | 'bold',
  family: string,
): number {
  const maxHeight = Math.max(10, box.height * 0.78)
  let size = Math.max(10, Math.floor(maxHeight))
  context.font = fontString(weight, size, family)
  while (size > 10 && context.measureText(text).width > box.width * 0.96) {
    size -= 1
    context.font = fontString(weight, size, family)
  }
  return size
}

function verticalChars(text: string): string[] {
  return Array.from(text.replace(/\s+/g, '')).filter(Boolean)
}

function drawTextItem(context: CoverCanvasContext, text: CoverSpecText, box: CoverPixelBox) {
  const isSeal = text.role === 'seal'
  const isSymbol = text.fontStyle === 'symbol'
  const fallbackColor = isSeal ? '#c9302b' : '#1b1a17'
  const color = cssColor(text.color, fallbackColor)
  const weight: 'normal' | 'bold' = isSymbol ? 'normal' : isSeal || text.weight === 'bold' ? 'bold' : 'normal'
  const family = fontFamilyOf(text)
  const paddingX = Math.max(2, box.width * 0.02)
  const paddingY = Math.max(2, box.height * 0.04)
  const inner = {
    x: box.x + paddingX,
    y: box.y + paddingY,
    width: Math.max(4, box.width - paddingX * 2),
    height: Math.max(4, box.height - paddingY * 2),
  }
  context.save()
  context.fillStyle = color
  context.strokeStyle = color
  if (isSeal) {
    context.globalAlpha = 0.72
    context.lineWidth = Math.max(1.5, Math.min(inner.width, inner.height) * 0.05)
    drawRounded(context, box.x, box.y, box.width, box.height, Math.min(8, box.width * 0.12))
    context.stroke()
  }
  const vertical = text.orientation === 'vertical' || isSeal
  if (vertical) {
    const chars = verticalChars(text.text)
    if (chars.length === 0) {
      context.restore()
      return
    }
    let size = Math.max(10, Math.floor(Math.min(inner.width * 0.92, (inner.height / chars.length) * 0.92)))
    context.font = fontString(weight, size, family)
    const widest = Math.max(...chars.map((char) => context.measureText(char).width))
    if (widest > inner.width) {
      size = Math.max(9, Math.floor((size * inner.width) / widest))
      context.font = fontString(weight, size, family)
    }
    const step = Math.min(size * 1.08, inner.height / chars.length)
    const total = step * (chars.length - 1) + size
    let y = inner.y + Math.max(0, (inner.height - total) / 2) + size * 0.5
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    chars.forEach((char) => {
      const x = inner.x + inner.width / 2
      if (isSeal && context.strokeText) {
        context.save()
        context.globalAlpha = 0.3
        context.lineWidth = 2
        context.strokeText(char, x, y)
        context.restore()
      }
      context.fillText(char, x, y)
      y += step
    })
  } else {
    const lines = text.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (lines.length > 1) {
      const lineCount = lines.length
      let size = Math.max(10, Math.floor((inner.height / lineCount) * 0.82))
      context.font = fontString(weight, size, family)
      while (size > 10 && Math.max(...lines.map((line) => context.measureText(line).width)) > inner.width * 0.96) {
        size -= 1
        context.font = fontString(weight, size, family)
      }
      const lineHeight = inner.height / lineCount
      context.textBaseline = 'middle'
      context.textAlign = text.align
      const x =
        text.align === 'left' ? inner.x : text.align === 'right' ? inner.x + inner.width : inner.x + inner.width / 2
      lines.forEach((line, index) => {
        const y = inner.y + lineHeight * (index + 0.5) + size * 0.02
        if (context.strokeText && !isSeal) {
          context.save()
          context.strokeStyle = 'rgba(255, 251, 240, 0.72)'
          context.lineWidth = Math.max(2, size * 0.12)
          context.strokeText(line, x, y)
          context.restore()
        }
        context.fillStyle = color
        context.fillText(line, x, y)
      })
    } else {
      const size = fitHorizontalFontSize(context, text.text, inner, weight, family)
      context.font = fontString(weight, size, family)
      context.textBaseline = 'middle'
      context.textAlign = text.align
      const x =
        text.align === 'left' ? inner.x : text.align === 'right' ? inner.x + inner.width : inner.x + inner.width / 2
      const y = inner.y + inner.height / 2 + size * 0.02
      // 浅色描边保证压在任何底纹上都清楚，再上正文字色
      if (context.strokeText && !isSeal) {
        context.save()
        context.strokeStyle = 'rgba(255, 251, 240, 0.72)'
        context.lineWidth = Math.max(2, size * 0.12)
        context.strokeText(text.text, x, y)
        context.restore()
      }
      context.fillStyle = color
      context.fillText(text.text, x, y)
    }
  }
  context.restore()
}

/** 在生成插画上按结构规格重绘所有文字；返回最终 1080x1440 cover data URL。 */
export async function composeCoverImage(input: {
  spec: CoverSpec
  illustrationDataUrl: string
  width?: number
  height?: number
  runtime?: CoverCanvasRuntime
}): Promise<string> {
  const runtime = input.runtime ?? browserCoverCanvasRuntime
  const width = input.width ?? XHS_PUBLISH_SPEC.outputWidth
  const height = input.height ?? XHS_PUBLISH_SPEC.outputHeight
  const bitmap = await runtime.decode(input.illustrationDataUrl)
  try {
    if (bitmap.width <= 0 || bitmap.height <= 0) {
      throw new AppError({ kind: 'validation', message: '封面生成图尺寸无效' })
    }
    const canvas = runtime.createCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new AppError({ kind: 'validation', message: '浏览器无法创建封面合成画布' })
    context.fillStyle = '#F7F1E6'
    context.fillRect(0, 0, width, height)
    enableHighQualitySmoothing(context)
    // 生成图保持 3:4，按 cover 铺满画布
    drawImageCover(context, bitmap as unknown as CanvasImageSource, bitmap.width, bitmap.height, {
      x: 0,
      y: 0,
      width,
      height,
    })
    for (const text of input.spec.texts) {
      if (text.role !== 'title') continue
      if (!text.text.trim()) continue
      drawTextItem(context, text, toPixelBox(text.box, width, height))
    }
    return canvas.toDataURL('image/png')
  } finally {
    bitmap.close?.()
  }
}

/** 从生成结果中提取纯画面预览时使用：给测试/审计留一个纯函数检查文字清单。 */
export function coverCompositionLines(spec: CoverSpec): string[] {
  return spec.texts.filter((item) => item.role === 'title' && item.text.trim()).map((item) => item.text.trim())
}
