/** 全流程交付包打包：当前工作台与历史记录直接导出共用同一套 ZIP 组装逻辑。 */

import { ENDPOINTS } from '../endpoints.ts'
import { messageOf } from '../errors.ts'
import { dataUrlToBlob } from '../image-data.ts'
import { buildZip, type ZipEntry } from '../zip.ts'
import { buildContactSheet, type ComposeQa, type CoverQa, composeRedrawCover, composeRedrawImage } from './compose.ts'
import { ensurePublishPlan, promptForCover, type RedrawDraft } from './draft.ts'
import {
  buildCopyMarkdown,
  buildGenerationRecordMarkdown,
  buildLayoutSpecJson,
  buildManifestJson,
  buildQaReportMarkdown,
  buildSourceAnalysisMarkdown,
  imageFileName,
  panelFileStem,
  type RedrawPackageData,
  redrawPackageFilename,
} from './export.ts'
import { buildCoverPlanJson, buildPlatformEntries, buildPlatformsJson, buildPlatformsMarkdown } from './publish.ts'
import { resolveExportPrompts } from './snapshots.ts'
import { REDRAW_ASSETS } from './template.ts'

export interface RedrawPanelStatusText {
  top: string
  bottom: string
}

export interface BuildRedrawPackageInput {
  draft: RedrawDraft
  characterRefCount: number
  composed: Record<number, string>
  composedQa: Record<number, ComposeQa>
  cover: { composed?: string; qa?: CoverQa | null; prompt?: string }
  panelStatus: Record<number, RedrawPanelStatusText>
  exportedAt?: string
}

export interface BuiltRedrawPackage {
  blob: Blob
  filename: string
  imageCount: number
  exportedAt: string
  warnings: string[]
}

export async function buildRedrawPackageZip(input: BuildRedrawPackageInput): Promise<BuiltRedrawPackage> {
  const { draft } = input
  const imageIndexes = Object.keys(input.composed)
    .map((key) => Number(key))
    .filter((index) => Number.isInteger(index))
    .sort((a, b) => a - b)
  if (imageIndexes.length === 0) throw new Error('没有可导出的成图')

  const title = draft.source?.title || draft.question?.trim() || draft.copy[0]?.top || '未命名'
  const exportedAt = input.exportedAt ?? new Date().toISOString()
  const coverComposed = input.cover.composed
  const coverGenerated = Boolean(coverComposed)
  const resolution = resolveExportPrompts(draft, input.characterRefCount, {
    composedIndexes: imageIndexes,
    coverGenerated,
  })
  const prompts = resolution.prompts
  const coverPrompt = draft.generation?.cover?.prompt ?? input.cover.prompt ?? resolution.coverPrompt
  const publish = ensurePublishPlan(draft)
  const packageData: RedrawPackageData = {
    title,
    exportedAt,
    source: draft.source,
    question: draft.question?.trim() || '',
    copy: draft.copy,
    briefs: draft.briefs,
    prompts,
    images: imageIndexes.map((index) => ({
      index,
      qa: input.composedQa[index] ?? null,
      panelStatus: input.panelStatus[index] ?? { top: '未生成', bottom: '未生成' },
    })),
    cover: { generated: coverGenerated, qa: input.cover.qa ?? null },
    publish,
    character: {
      mode: draft.characterMode,
      label: draft.characterLabel,
      description: draft.characterDescription || draft.characterPrompt,
    },
    stylePrompt: draft.stylePrompt,
    credit: draft.credit,
    manualQa: draft.manualQa,
    stale: resolution.stale,
    model: ENDPOINTS.image.model,
    endpoint: ENDPOINTS.image.baseUrl,
    warnings: [...draft.warnings, ...resolution.warnings],
  }

  const entries: ZipEntry[] = []
  const files: string[] = []
  if (coverGenerated && coverComposed) {
    const blob = dataUrlToBlob(coverComposed)
    const path = 'images/00-cover.png'
    entries.push({ path, data: new Uint8Array(await blob.arrayBuffer()) })
    files.push(path)
  } else {
    packageData.warnings.push('封面未生成：交付包只含内容图')
  }
  for (const index of imageIndexes) {
    const dataUrl = input.composed[index]
    if (!dataUrl) continue
    const blob = dataUrlToBlob(dataUrl)
    const path = `images/${imageFileName(index)}`
    entries.push({ path, data: new Uint8Array(await blob.arrayBuffer()) })
    files.push(path)
  }

  const contactSources = [
    ...(coverGenerated && coverComposed ? [coverComposed] : []),
    ...imageIndexes.map((index) => input.composed[index]).filter((value): value is string => Boolean(value)),
  ]
  try {
    const sheet = await buildContactSheet(contactSources)
    const path = 'preview/contact.jpg'
    entries.push({ path, data: new Uint8Array(await sheet.blob.arrayBuffer()) })
    files.push(path)
  } catch (error) {
    packageData.warnings.push(`预览拼图生成失败：${messageOf(error)}`)
  }

  const textEntries: [string, string][] = [
    ['reports/source-analysis.md', buildSourceAnalysisMarkdown(packageData)],
    ['reports/qa-report.md', buildQaReportMarkdown(packageData)],
    ['reports/copy.md', buildCopyMarkdown(packageData)],
    ['reports/generation-record.md', buildGenerationRecordMarkdown(packageData)],
    ['prompts/style.txt', draft.stylePrompt],
    ['specs/layout-spec.json', buildLayoutSpecJson()],
    ['publish/platforms.md', buildPlatformsMarkdown(publish)],
    ['publish/platforms.json', buildPlatformsJson(publish)],
    ['publish/cover-plan.json', buildCoverPlanJson(publish.cover)],
  ]
  for (const prompt of prompts) {
    textEntries.push([`prompts/${panelFileStem(prompt.index, 'top')}.txt`, prompt.top])
    textEntries.push([`prompts/${panelFileStem(prompt.index, 'bottom')}.txt`, prompt.bottom])
  }
  if (coverGenerated) {
    textEntries.push([
      'prompts/cover.txt',
      coverPrompt ?? promptForCover(draft, input.characterRefCount, publish.cover),
    ])
  }
  for (const entry of buildPlatformEntries(publish)) textEntries.push([entry.path, entry.data])
  for (const [path, data] of textEntries) {
    entries.push({ path, data })
    files.push(path)
  }

  const manifestPath = 'manifest.json'
  entries.push({ path: manifestPath, data: buildManifestJson(packageData, [...files, manifestPath]) })
  const blob = buildZip(entries)
  const imageCount = imageIndexes.length + (coverGenerated ? 1 : 0)
  const filename = redrawPackageFilename(title, imageCount)
  return { blob, filename, imageCount, exportedAt, warnings: packageData.warnings }
}

export interface ComposedHistoryAssets {
  composed: Record<number, string>
  composedQa: Record<number, ComposeQa>
  cover: { composed?: string; qa?: CoverQa | null }
  panelStatus: Record<number, RedrawPanelStatusText>
}

/** 历史记录直接导出：按记录里的单格、当前文案和封面方案重新合成，保证标题与 QA 与快照一致。 */
export async function composeHistoryAssets(
  draft: RedrawDraft,
  panels: Record<number, string>,
  coverPanel?: string,
): Promise<ComposedHistoryAssets> {
  const composed: Record<number, string> = {}
  const composedQa: Record<number, ComposeQa> = {}
  const panelStatus: Record<number, RedrawPanelStatusText> = {}
  for (const copy of draft.copy) {
    const top = panels[copy.index * 2]
    const bottom = panels[copy.index * 2 + 1]
    panelStatus[copy.index] = { top: top ? '成功' : '未生成', bottom: bottom ? '成功' : '未生成' }
    if (!top || !bottom) continue
    try {
      const result = await composeRedrawImage({
        parchmentSrc: REDRAW_ASSETS.parchment,
        topPanelSrc: top,
        bottomPanelSrc: bottom,
        topTitle: copy.top,
        bottomTitle: copy.bottom,
      })
      composed[copy.index] = result.dataUrl
      composedQa[copy.index] = result.qa
    } catch (error) {
      panelStatus[copy.index] = {
        top: `合成失败：${messageOf(error)}`,
        bottom: `合成失败：${messageOf(error)}`,
      }
    }
  }

  let cover: { composed?: string; qa?: CoverQa | null } = {}
  if (coverPanel) {
    const publish = ensurePublishPlan(draft)
    try {
      const result = await composeRedrawCover({
        parchmentSrc: REDRAW_ASSETS.parchment,
        panelSrc: coverPanel,
        title: publish.cover.title,
        subtitle: publish.cover.subtitle,
      })
      cover = { composed: result.dataUrl, qa: result.qa }
    } catch (error) {
      console.warn('[双格重绘] 历史封面合成失败', error)
    }
  }
  return { composed, composedQa, cover, panelStatus }
}
