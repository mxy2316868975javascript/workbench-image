/** 单格生图：拼提示词 + 调流式生图，返回 dataUrl 和 seed。端点与模型全部由参数传入。 */

import { AppError } from '@/lib/errors'
import { DEFAULT_NEGATIVE_PROMPT } from '@/lib/generation/types'
import { imageToDataUrl, streamImage } from '@/lib/openai'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '@/lib/openai/timeouts'
import type { ImageQuality, ImageReferenceMode, OpenAIEndpoint, ReferenceImage } from '@/lib/openai/types'
import { DEFAULT_PANEL_SIZE, MAX_PANEL_CANDIDATES, MAX_REFERENCE_IMAGES } from '../constants.ts'
import type { PanelSpec, Template } from '../types.ts'

export interface PanelPromptOptions {
  ipName?: string | null
  ipDescription?: string | null
  style?: string | null
  template?: Template | null
  referenceCount?: number
  extra?: string | null
}

function section(title: string, lines: string[]): string {
  const body = lines.filter(Boolean).join('\n')
  return body ? `[${title}]\n${body}` : ''
}

function line(label: string, value: string | null | undefined): string {
  const text = value?.trim()
  return text ? `${label}：${text}` : ''
}

/** 画面脚本拼成的生图提示词；promptOverride 非空时原样使用。 */
export function buildPanelImagePrompt(panel: PanelSpec, options: PanelPromptOptions = {}): string {
  const override = panel.promptOverride.trim()
  if (override) return override

  const sections = [
    section('画风', [line('画风', options.style)]),
    section('角色', [line('主角', options.ipName), line('设定', options.ipDescription)]),
    section('画面', [
      line('场景', panel.scene),
      line('动作', panel.action),
      line('表情', panel.expression),
      line('道具', panel.props.join('、')),
      line('背景', panel.background),
      line('构图', panel.composition),
      // factory 的 textZone 是模板槽位 id（如 panel-1-title），不要喂给生图模型。
      /[\u4e00-\u9fff]/.test(panel.textZone) ? line('文字区', panel.textZone) : '',
    ]),
    section('版式', [
      line('画布', '1080×1440 竖版中的横向画面格，主体居中，上下留出裁切余量'),
      line('模板', options.template?.name),
    ]),
    section('参考', [
      (options.referenceCount ?? 0) > 0 ? '参考图优先保证脸型、发型、配色、服装和标志物一致；不要融合其他角色。' : '',
    ]),
    section('要求', [
      '单幅插画或摄影画面，构图完整，主体清晰；',
      '不要出现文字、字母、数字、对话气泡、水印、签名；',
      '不要拼图、分镜网格、边框或说明标签。',
      options.extra?.trim() ?? '',
    ]),
  ].filter(Boolean)

  return sections.join('\n\n')
}

/** 负向词：本格自定义 + 额外要求 + 全局默认，去空后按分号拼接。 */
export function buildPanelNegativePrompt(panel: PanelSpec, extra?: string | null): string {
  const phrases = [panel.negativePrompt.trim(), extra?.trim() ?? '', DEFAULT_NEGATIVE_PROMPT.trim()].filter(Boolean)
  return Array.from(new Set(phrases)).join('；')
}

export interface PanelCandidateInput {
  endpoint: OpenAIEndpoint
  model: string
  panel: PanelSpec
  /** 不传时用 buildPanelImagePrompt(panel, promptOptions) */
  prompt?: string
  promptOptions?: PanelPromptOptions
  negativePrompt?: string
  size?: string
  count?: number
  quality?: ImageQuality
  seed?: number
  references?: ReferenceImage[]
  referenceMode?: ImageReferenceMode
  signal?: AbortSignal
  logLabel?: string
  connectTimeoutMs?: number
  idleTimeoutMs?: number
}

export interface PanelCandidate {
  dataUrl: string
  seed: number | null
  revisedPrompt: string | null
}

/**
 * 生成单格候选图。只负责请求和解析，不落库；调用方拿到 dataUrl 后自行保存。
 * 部分端点忽略 n，因此以实际 completed 事件为准。
 */
export async function generatePanelCandidates(input: PanelCandidateInput): Promise<PanelCandidate[]> {
  if (!input.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先填写图片模型名称' })
  }

  const prompt = input.prompt?.trim() || buildPanelImagePrompt(input.panel, input.promptOptions)
  if (!prompt) {
    throw new AppError({ kind: 'validation', message: '提示词为空，无法生图' })
  }

  const count = Math.min(MAX_PANEL_CANDIDATES, Math.max(1, Math.trunc(input.count ?? 1)))
  const references = (input.references ?? []).slice(0, MAX_REFERENCE_IMAGES)
  const referenceMode: ImageReferenceMode | undefined = references.length ? (input.referenceMode ?? 'edits') : undefined
  const size = input.size?.trim() || input.panel.size.trim() || DEFAULT_PANEL_SIZE
  const negativePrompt = input.negativePrompt ?? buildPanelNegativePrompt(input.panel)

  const candidates: PanelCandidate[] = []
  const seen = new Set<string>()
  const events = streamImage(
    input.endpoint,
    {
      model: input.model,
      prompt,
      n: count,
      size,
      quality: input.quality,
      outputFormat: 'png',
      partialImages: 0,
      referenceImages: references.length > 0 ? references : undefined,
      referenceMode,
      inputFidelity: referenceMode === 'edits' ? 'high' : undefined,
      seed: input.seed,
      negativePrompt: negativePrompt || undefined,
    },
    {
      signal: input.signal,
      connectTimeoutMs: input.connectTimeoutMs ?? IMAGE_CONNECT_TIMEOUT_MS,
      idleTimeoutMs: input.idleTimeoutMs ?? IMAGE_IDLE_TIMEOUT_MS,
      logLabel: input.logLabel ?? '内容工作台单格图',
    },
  )

  for await (const event of events) {
    if (event.type !== 'completed') continue
    const dataUrl = imageToDataUrl(event.image)
    if (!dataUrl || seen.has(dataUrl)) continue
    seen.add(dataUrl)
    candidates.push({
      dataUrl,
      seed: event.image.seed ?? input.seed ?? null,
      revisedPrompt: event.image.revisedPrompt,
    })
    if (candidates.length >= count) break
  }

  if (candidates.length === 0) {
    throw new AppError({ kind: 'http', message: '端点没有返回可用图片' })
  }
  return candidates
}
