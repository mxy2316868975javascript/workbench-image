/** 成品渲染：DrawOp → OffscreenCanvas → PNG Blob。 */
import type { AdhdCard, ComicPage, IllustrationShot } from '../../types'
import { ADHD_LAYOUT, CLASSIC_LAYOUT, SINGLE_LAYOUT } from './layout'
import {
  buildAdhdCardOps,
  buildClassicPageOps,
  buildSinglePageOps,
  type AdhdCardOptions,
  type ClassicPageOptions,
  type DrawOp,
  type SinglePageOptions,
} from './ops'
import { ensureFontsReady, paintOps, type ImageResolver } from './paint'

export interface RenderOptions {
  resolveImage?: ImageResolver
  fontFamily?: string
}

type RenderCanvas = OffscreenCanvas | HTMLCanvasElement

function createCanvas(width: number, height: number): RenderCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  }
  throw new Error('当前环境不支持 Canvas')
}

async function canvasToPng(canvas: RenderCanvas): Promise<Blob> {
  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob({ type: 'image/png' })
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG 导出失败'))
    }, 'image/png')
  })
}

export async function renderOpsToPng(
  ops: DrawOp[],
  width: number,
  height: number,
  options: RenderOptions = {},
): Promise<Blob> {
  await ensureFontsReady()
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null
  if (!ctx) throw new Error('无法创建画布')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  await paintOps(ctx, ops, {
    resolveImage: options.resolveImage,
    fontFamily: options.fontFamily,
  })
  return canvasToPng(canvas)
}

/** 古风双格成品：1080×1440，两格满幅 + 顶部大字。 */
export function renderClassicPage(
  page: ComicPage,
  options: ClassicPageOptions & RenderOptions = {},
): Promise<Blob> {
  const ops = buildClassicPageOps(page, options)
  return renderOpsToPng(ops, CLASSIC_LAYOUT.width, CLASSIC_LAYOUT.height, options)
}

/** ADHD 行动卡成品：1080×1440，纯排版 + 可选无字插画。 */
export function renderAdhdCard(
  card: AdhdCard,
  options: AdhdCardOptions & RenderOptions,
): Promise<Blob> {
  const ops = buildAdhdCardOps(card, options)
  return renderOpsToPng(ops, ADHD_LAYOUT.width, ADHD_LAYOUT.height, options)
}

export function renderSinglePage(
  shot: Pick<IllustrationShot, 'theme' | 'coreIdea' | 'labels'>,
  options: SinglePageOptions & RenderOptions = {},
): Promise<Blob> {
  const ops = buildSinglePageOps(shot, options)
  return renderOpsToPng(ops, SINGLE_LAYOUT.width, SINGLE_LAYOUT.height, options)
}
