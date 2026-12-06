/** 导出：效果图/图纸 PNG、用色 CSV、打包 ZIP；复用 lib/zip 的下载与打包。 */
import { buildZip, downloadBlob } from '../zip.ts'
import { choosePatternCell, PATTERN_EXPORT_SCALE } from './patternLayout.ts'
import { renderBeadPreview, renderPatternSheet } from './render.ts'
import { buildColorCsv } from './result.ts'
import type { PerlerConfig, PerlerResult } from './types.ts'

export function safeFileName(name: string, fallback = '拼豆作品'): string {
  const cleaned = Array.from(name.trim())
    .filter((char) => char.charCodeAt(0) >= 32)
    .join('')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 60)
  return cleaned || fallback
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('图纸生成失败，请重试'))
    }, 'image/png')
  })
}

function baseName(name: string, result: PerlerResult): string {
  return `${safeFileName(name)}-${result.grid}x${result.grid}`
}

export async function exportPreviewPng(result: PerlerResult, name: string, holes: boolean): Promise<void> {
  const canvas = renderBeadPreview(result, { holes })
  const blob = await canvasToPng(canvas)
  downloadBlob(blob, `${baseName(name, result)}-效果图.png`)
}

export interface PatternExportOptions {
  showCoords: boolean
  showLegend: boolean
  showCellCodes: boolean
}

export async function exportPatternPng(
  result: PerlerResult,
  name: string,
  options: PatternExportOptions,
): Promise<void> {
  const cell = choosePatternCell(result.grid, result.used.length)
  const canvas = renderPatternSheet(result, {
    cell,
    scale: PATTERN_EXPORT_SCALE,
    showCoords: options.showCoords,
    showLegend: options.showLegend,
    showCellCodes: options.showCellCodes,
  })
  const blob = await canvasToPng(canvas)
  downloadBlob(blob, `${baseName(name, result)}-图纸.png`)
}

export function exportColorsCsv(result: PerlerResult, name: string): void {
  const blob = new Blob(['\uFEFF', buildColorCsv(result)], { type: 'text/csv;charset=utf-8' })
  downloadBlob(blob, `${baseName(name, result)}-用色.csv`)
}

function buildProjectJson(result: PerlerResult, config: PerlerConfig, name: string): string {
  return JSON.stringify(
    {
      kind: 'perler-project',
      version: 1,
      name,
      generatedAt: new Date().toISOString(),
      config,
      grid: result.grid,
      total: result.total,
      sizeCm: result.sizeCm,
      colors: result.used.map((color) => ({
        code: color.code,
        name: color.name,
        hex: color.hex,
        count: color.count,
      })),
    },
    null,
    2,
  )
}

function buildReadme(result: PerlerResult, config: PerlerConfig, name: string): string {
  const beadLabel = config.beadSizeMm === 5 ? '5mm 标准豆' : '2.6mm 迷你豆'
  return [
    '拼豆图纸包',
    `作品：${name}`,
    `规格：${result.grid} × ${result.grid}，共 ${result.total} 颗，${result.used.length} 色`,
    `豆径：${beadLabel}，成品约 ${result.sizeCm} cm`,
    '',
    '文件说明：',
    '- preview.png   拼豆效果图',
    '- pattern.png   施工图纸，每格 = 1 颗豆，每 10 格粗线',
    '- colors.csv    用色清单（Excel 可直接打开）',
    '- project.json  生成参数与用量，便于留档',
    '',
    '施工提示：',
    '1. 按图纸从左上角开始，对照行列坐标逐格摆放。',
    '2. 每 10 格粗线对应一个分块，可先按块备豆。',
    '3. 熨烫前用美纹纸固定，避免豆子移位。',
    '',
    '色板为常见拼豆色的近似值，采购时请以商家色卡为准。',
  ].join('\n')
}

/** 一键打包：效果图 + 图纸 + CSV + 参数 JSON。 */
export async function exportPerlerZip(
  result: PerlerResult,
  config: PerlerConfig,
  name: string,
  options: PatternExportOptions,
): Promise<void> {
  const cell = choosePatternCell(result.grid, result.used.length)
  const previewCanvas = renderBeadPreview(result, { holes: config.showBeadHoles })
  const patternCanvas = renderPatternSheet(result, {
    cell,
    scale: PATTERN_EXPORT_SCALE,
    showCoords: options.showCoords,
    showLegend: options.showLegend,
    showCellCodes: options.showCellCodes,
  })
  const [previewBlob, patternBlob] = await Promise.all([canvasToPng(previewCanvas), canvasToPng(patternCanvas)])

  const zip = buildZip([
    { path: 'preview.png', data: new Uint8Array(await previewBlob.arrayBuffer()) },
    { path: 'pattern.png', data: new Uint8Array(await patternBlob.arrayBuffer()) },
    { path: 'colors.csv', data: `\uFEFF${buildColorCsv(result)}` },
    { path: 'project.json', data: buildProjectJson(result, config, name) },
    { path: 'README.txt', data: buildReadme(result, config, name) },
  ])
  downloadBlob(zip, `${baseName(name, result)}.zip`)
}
