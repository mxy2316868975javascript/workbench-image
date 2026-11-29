/**
 * 反推项目恢复时的白名单校验：旧版本记录、损坏 Blob、非法字段都在这里兜底。
 * 抽成纯函数模块，便于单测，也避免 reverseStore 越写越大。
 */
import { uid } from './image-utils'
import { sanitizeAnalysis } from './reverse-analysis'
import type {
  GenParams,
  ReverseArticleSection,
  ReverseGroupPlan,
  ReverseItem,
  ReverseProject,
  ReverseSourceNote,
} from './types'
import { DEFAULT_PARAMS } from './types'

export const MAX_GROUP_PLAN_SECTIONS = 10

export function isBlob(value: unknown): value is Blob {
  return value instanceof Blob
}

/**
 * 文章内容签名：用于判断画面方案、配图策略是否基于同一版文章。
 * 反推侧生成画面方案和配图侧同步上游都复用它。
 */
export function groupArticleSignature(plan: ReverseGroupPlan): string {
  return [
    plan.title,
    plan.article,
    ...plan.sections.map((section) => `${section.id}|${section.title}|${section.text}`),
  ].join('\n')
}

export function sanitizeParams(raw: unknown): GenParams {
  const p = (raw ?? {}) as Partial<GenParams>
  return {
    size: typeof p.size === 'string' ? p.size : DEFAULT_PARAMS.size,
    quality: typeof p.quality === 'string' ? p.quality : DEFAULT_PARAMS.quality,
    background: typeof p.background === 'string' ? p.background : DEFAULT_PARAMS.background,
    output_format: typeof p.output_format === 'string' ? p.output_format : DEFAULT_PARAMS.output_format,
  }
}

function pickText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const value = raw.trim()
  return value ? raw : undefined
}

export function sanitizeGroupPlan(raw: unknown): ReverseGroupPlan | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const promptVersion = typeof obj.promptVersion === 'number' ? obj.promptVersion : undefined
  const sections: ReverseArticleSection[] = []
  if (Array.isArray(obj.sections)) {
    for (const entry of obj.sections) {
      if (sections.length >= MAX_GROUP_PLAN_SECTIONS) break
      if (!entry || typeof entry !== 'object') continue
      const section = entry as Record<string, unknown>
      const text = typeof section.text === 'string' ? section.text : ''
      if (!text.trim()) continue
      const id = typeof section.id === 'string' && section.id.trim() ? section.id : uid('rs_')
      const imageHint = typeof section.imageHint === 'string' && section.imageHint.trim()
        ? section.imageHint
        : promptVersion === 2 || promptVersion === 3
          ? ''
          : text
      sections.push({
        id,
        title: typeof section.title === 'string' ? section.title : '',
        text,
        imageHint,
        imageText: typeof section.imageText === 'string' ? section.imageText : '',
        imagePrompt: typeof section.imagePrompt === 'string' ? section.imagePrompt : '',
        taskId: typeof section.taskId === 'string' ? section.taskId : undefined,
      })
    }
  }
  const groupPrompt = typeof obj.groupPrompt === 'string' ? obj.groupPrompt : ''
  if (!groupPrompt.trim() || sections.length === 0) return undefined

  const generationParams =
    obj.generationParams && typeof obj.generationParams === 'object'
      ? sanitizeParams(obj.generationParams)
      : undefined

  return {
    keywords: typeof obj.keywords === 'string' ? obj.keywords : '',
    title: typeof obj.title === 'string' ? obj.title : '',
    article: typeof obj.article === 'string' ? obj.article : '',
    sections,
    groupPrompt,
    imageSeriesTitle: typeof obj.imageSeriesTitle === 'string' ? obj.imageSeriesTitle : undefined,
    promptVersion,
    ipId: typeof obj.ipId === 'string' ? obj.ipId : undefined,
    articleUpdatedAt: typeof obj.articleUpdatedAt === 'number' ? obj.articleUpdatedAt : undefined,
    visualsGeneratedAt: typeof obj.visualsGeneratedAt === 'number' ? obj.visualsGeneratedAt : undefined,
    generationParams,
    outputMode: obj.outputMode === 'xiaohei' ? 'xiaohei' : undefined,
    illustrationProjectId:
      typeof obj.illustrationProjectId === 'string' ? obj.illustrationProjectId : undefined,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  }
}

export function sanitizeSourceNote(raw: unknown): ReverseSourceNote | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const title = typeof obj.title === 'string' ? obj.title.trim() : ''
  const url = typeof obj.url === 'string' ? obj.url.trim() : ''
  if (!title && !url) return undefined
  return {
    title,
    author: typeof obj.author === 'string' ? obj.author.trim() : '',
    url,
    desc: typeof obj.desc === 'string' ? obj.desc.trim() : undefined,
  }
}

export function sanitizeProject(raw: ReverseProject | undefined): ReverseProject | null {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.items)) return null
  const items: ReverseItem[] = []
  for (const item of raw.items) {
    if (!item || !isBlob(item.sourceBlob)) continue
    const interrupted = item.status === 'reversing'
    const status: ReverseItem['status'] = interrupted ? 'failed' : item.status
    items.push({
      id: typeof item.id === 'string' ? item.id : uid('ri_'),
      position: items.length,
      sourceBlob: item.sourceBlob,
      sourceThumb: isBlob(item.sourceThumb) ? item.sourceThumb : item.sourceBlob,
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      analysis: sanitizeAnalysis(item.analysis),
      status: ['uploaded', 'ready', 'failed'].includes(status) ? status : 'uploaded',
      error: interrupted ? '上次反推被中断，可重试' : typeof item.error === 'string' ? item.error : undefined,
      warning: typeof item.warning === 'string' ? item.warning : undefined,
      taskId: typeof item.taskId === 'string' ? item.taskId : undefined,
      resultImageIds: Array.isArray(item.resultImageIds)
        ? item.resultImageIds.filter((id): id is string => typeof id === 'string')
        : undefined,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    })
  }

  const suggestedSections =
    typeof raw.suggestedSections === 'number' && Number.isFinite(raw.suggestedSections)
      ? Math.min(MAX_GROUP_PLAN_SECTIONS, Math.max(1, Math.round(raw.suggestedSections)))
      : undefined

  return {
    version: 1,
    id: typeof raw.id === 'string' ? raw.id : uid('rp_'),
    name: typeof raw.name === 'string' ? raw.name : '反推项目',
    items,
    params: sanitizeParams(raw.params),
    sharedPrompt: pickText(raw.sharedPrompt),
    stylePromptVersion: typeof raw.stylePromptVersion === 'number' ? raw.stylePromptVersion : undefined,
    sharedAnalysis: sanitizeAnalysis(raw.sharedAnalysis),
    selectedIpId: typeof raw.selectedIpId === 'string' ? raw.selectedIpId : undefined,
    articleStyle: pickText(raw.articleStyle),
    sourceText: pickText(raw.sourceText),
    suggestedSections,
    styleUpdatedAt: typeof raw.styleUpdatedAt === 'number' ? raw.styleUpdatedAt : undefined,
    groupPlan: sanitizeGroupPlan(raw.groupPlan),
    sourceNote: sanitizeSourceNote(raw.sourceNote),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  }
}
