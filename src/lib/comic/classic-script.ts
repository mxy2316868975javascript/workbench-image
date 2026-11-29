/**
 * 「古风双格大字」脚本（仿写模式）。
 *
 * 每页 3:4 竖版、上下两格；每格顶部一句 6-14 字粗黑大字。
 * 句式按用户指定：古今对照（真实历史人物 + 也只能…）、诗句拆句（原句上下半句）、
 * 或混合（前半历史人物，后半诗句）。整组只讲一个主题。
 */
import { contentToText, requestChatJson } from '../chat-client'
import { extractJson } from '../llm'
import { uid } from '../image-utils'
import { sanitizePublish } from '../illustration/project'
import { fallbackPublish, validatePublish } from './publish'
import type {
  ClassicCopyMode,
  ClassicTone,
  ComicPage,
  IllustrationPublish,
  IllustrationSettings,
} from '../types'
import type { OperationTrace } from '../operation-log'

export const MIN_CLASSIC_PAGES = 4
export const MAX_CLASSIC_PAGES = 10
export const DEFAULT_CLASSIC_PAGES = 6
export const CLASSIC_MAX_CHARS = 14
export const CLASSIC_MIN_CHARS = 6

export type ClassicCaptionMode = 'contrast' | 'couplet'

export const CLASSIC_MODE_LABELS: Record<ClassicCopyMode, string> = {
  mixed: '混合（前半历史人物，后半诗句）',
  contrast: '古今对照',
  couplet: '诗句拆句',
}

export const CLASSIC_TONE_LABELS: Record<ClassicTone, string> = {
  wry: '自嘲',
  gentle: '温柔',
  sharp: '犀利',
}

/** 内置人物池：真实历史人物 + 明确的早年低谷，减少模型编造。 */
export const CLASSIC_FIGURE_POOL = [
  { name: '司马懿', lowPoint: '装病避祸，在家装病多年' },
  { name: '刘备', lowPoint: '早年编草鞋、街边卖草鞋' },
  { name: '勾践', lowPoint: '战败后替人养马' },
  { name: '姜太公', lowPoint: '直钩钓鱼，等一个愿意上钩的人' },
  { name: '韩信', lowPoint: '年轻时蹭饭被嫌弃' },
  { name: '苏秦', lowPoint: '游说失败回家，被嫂子冷眼' },
  { name: '重耳', lowPoint: '流亡十九年' },
  { name: '百里奚', lowPoint: '早年放牛，后来作为陪嫁奴隶被押送' },
] as const

const FIGURE_BLOCK = CLASSIC_FIGURE_POOL.map(
  (item) => `- ${item.name}：${item.lowPoint}`,
).join('\n')

function classicModeBlock(copyMode: ClassicCopyMode): string[] {
  if (copyMode === 'couplet') {
    return [
      '## 句式：诗句拆句（必须严格执行）',
      '- 上格和下格必须是同一句真实古诗、俗语或金句的上下半句，原句连续，不改写、不拼接、不编造。',
      '- 每页必须返回 source（诗名/作者/出处）。',
      '- 禁止写历史人物「早年低谷 → 现在翻身」的对照句；这一模式只写诗句。',
      '- 例：人有时运 / 花有花期；大鹏一日同风起 / 扶摇直上九万里；长风破浪会有时 / 直挂云帆济沧海；山重水复疑无路 / 柳暗花明又一村。',
    ]
  }
  if (copyMode === 'contrast') {
    return [
      '## 句式：古今对照（必须严格执行）',
      '- 上格必须严格是「{真实历史人物}大运未到的时候」，不能是职业、动物或虚构角色。',
      '- 下格必须紧接「也只能」或「也只是」，后面是一个具体、低姿态的早年处境。',
      '- 人物必须有真实典故；优先从下面的人物池里选。',
      '- 例：司马懿大运未到的时候 / 也只能在家装病',
      '',
      '## 人物池',
      FIGURE_BLOCK,
      '优先从池中选；使用池外人物时，必须是真实历史人物，并且有明确的早年低谷。',
    ]
  }
  return [
    '## 句式：混合（前半历史人物，后半诗句）',
    '- 前一半页面用古今对照（历史人物），后一半用诗句拆句；两种都服务同一个主题。',
    '- 古今对照：上格严格「{真实历史人物}大运未到的时候」，下格以「也只能/也只是」开头。',
    '- 诗句拆句：上下格是同一句真实古诗/俗语的上下半句，原句不改写，必须给 source。',
    '- 例：司马懿大运未到的时候 / 也只能在家装病；人有时运 / 花有花期。',
    '',
    '## 人物池',
    FIGURE_BLOCK,
    '优先从池中选；使用池外人物时，必须是真实历史人物，并且有明确的早年低谷。',
  ]
}

/** 按用户选择的句式生成系统提示词，避免无关示例把模型带偏。 */
export function buildClassicSystemPrompt(copyMode: ClassicCopyMode = 'mixed'): string {
  const schemaMode =
    copyMode === 'couplet' ? 'couplet' : copyMode === 'contrast' ? 'contrast' : 'contrast|couplet'
  return [
    '你是小红书「古风双格大字」的编剧。每页是一张 3:4 竖图，上下两格，每格顶部一句粗黑大字。',
    '整组只讲一个主题：标题和原文的核心情绪是什么，所有页面就都服务这个主题；不要一页一个无关话题。',
    '',
    ...classicModeBlock(copyMode),
    '',
    '## 文案',
    `- 每格 ${CLASSIC_MIN_CHARS}-${CLASSIC_MAX_CHARS} 个汉字，一行；不加句号。`,
    '- 具体、口语、有画面；不解释前因后果；上下格字数尽量接近，读起来有节奏。',
    '- 口吻按用户指定：自嘲、温柔或犀利；默认自嘲。',
    '- 不要照抄原文；保留原文的情绪，换新的人物、动作和场景。',
    '- 不要编造诗句，不要把现代句子伪装成古诗。',
    '',
    '## 参考样本',
    '- 如果用户提供了参考文案，只模仿它的句式、节奏和口吻；不要照抄其中的人物、事实或原句。',
    copyMode === 'couplet'
      ? '- 诗句模式下只参考诗句的断句和节奏，不要模仿历史人物对照句。'
      : '',
    '',
    '## 画面',
    '- visualA / visualB 只写无字画面：同一个圆脸古装小女孩在做什么、穿什么、场景和道具。',
    '- 角色固定：圆脸、齐刘海、深色丸子头或双髻、小眼睛、圆脸颊、半睁眼面无表情；每页按主题换朝代服装。',
    '- 上下格是同一主题的两种状态；主体放在画面下方，顶部约 20% 留给大字。',
    '- 每格画面写清这一格的表情（好奇、无奈、困惑、委屈、平静等），不要每一格都面无表情。',
    '- 画面里只出现主角一个角色；需要互动时用道具、空椅子、影子表达，不要写“另一个人 / 他 / 她 / 一只手”。',
    '- 不要写任何文字、标题、标注、对话气泡或水印。',
    '',
    '## 发布',
    '- publish.title：从最有力的一页取句，可加反差前缀；不要写成总结。',
    '- publish.body：3-5 句口语，复述「原来怎么样 → 现在怎么样」，最后一句给行动。',
    '- publish.tags：6 个，前面 3 个大词，后面 3 个小词。',
    '- publish.coverIndex：固定 0。',
    '',
    '## 输出',
    '只输出 JSON，不要 markdown 围栏或解释：',
    `{"title":"选题","pages":[{"mode":"${schemaMode}","t1":"上格大字","t2":"下格大字","visualA":"上格无字画面","visualB":"下格无字画面","source":"人物典故或诗句出处"}],"publish":{"title":"标题","body":"正文","tags":["#大词1","#大词2","#大词3","#小词1","#小词2","#小词3"],"coverIndex":0}}`,
  ].join('\n')
}

export const CLASSIC_SCRIPT_SYSTEM_PROMPT = buildClassicSystemPrompt('mixed')

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function clampClassicPageCount(value: number | undefined): number {
  const count = value && Number.isFinite(value) ? Math.round(value) : DEFAULT_CLASSIC_PAGES
  return Math.min(MAX_CLASSIC_PAGES, Math.max(MIN_CLASSIC_PAGES, count))
}

function caption(value: unknown, warnings: string[], label: string): string {
  const text = pick(value)
  const chars = Array.from(text)
  if (chars.length > CLASSIC_MAX_CHARS) {
    warnings.push(`${label}「${text}」${chars.length} 字，已截到 ${CLASSIC_MAX_CHARS} 字`)
    return chars.slice(0, CLASSIC_MAX_CHARS).join('')
  }
  return text
}

function normalizeMode(raw: unknown, t1: string, t2: string): ClassicCaptionMode {
  if (raw === 'contrast' || raw === 'couplet') return raw
  return t1.endsWith('大运未到的时候') || /^(也只能|也只是)/.test(t2) ? 'contrast' : 'couplet'
}

export interface ClassicScriptPage {
  mode?: ClassicCaptionMode
  t1: string
  t2: string
  visualA: string
  visualB: string
  source?: string
}

export interface ClassicScriptResult {
  title: string
  pages: ComicPage[]
  publish: IllustrationPublish
  warnings: string[]
}

export function parseClassicScript(
  text: string,
  options: { pageCount?: number; copyMode?: ClassicCopyMode } = {},
): ClassicScriptResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回古风双格脚本')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的脚本不是合法 JSON，请重试')
  }

  const rawPages = Array.isArray(json.pages)
    ? json.pages
    : Array.isArray(json.slides)
      ? json.slides
      : Array.isArray(json.items)
        ? json.items
        : null
  if (!rawPages) throw new Error('模型返回的脚本缺少 pages 数组')

  const target = clampClassicPageCount(options.pageCount)
  const requested = options.copyMode ?? 'mixed'
  const now = Date.now()
  const pages: ComicPage[] = []
  const warnings: string[] = []

  for (const [index, entry] of rawPages.entries()) {
    if (pages.length >= target) break
    if (!entry || typeof entry !== 'object') {
      warnings.push(`第 ${index + 1} 页不是对象，已跳过`)
      continue
    }
    const obj = entry as Record<string, unknown>
    const top = obj.top && typeof obj.top === 'object' ? (obj.top as Record<string, unknown>) : {}
    const bottom =
      obj.bottom && typeof obj.bottom === 'object' ? (obj.bottom as Record<string, unknown>) : {}
    const t1 = caption(obj.t1 ?? obj.topLine ?? top.line, warnings, `第 ${index + 1} 页上格`)
    const t2 = caption(obj.t2 ?? obj.bottomLine ?? bottom.line, warnings, `第 ${index + 1} 页下格`)
    const visualA = pick(obj.visualA ?? obj.visualTop ?? top.visual)
    const visualB = pick(obj.visualB ?? obj.visualBottom ?? bottom.visual)
    if (!t1 || !t2 || !visualA || !visualB) {
      warnings.push(`第 ${index + 1} 页缺少大字或画面，已跳过`)
      continue
    }
    const mode = normalizeMode(obj.mode, t1, t2)
    const source = pick(obj.source ?? obj.citation ?? obj.from)
    const looksContrast = /大运未到的时候$/.test(t1) || /^(也只能|也只是)/.test(t2)
    // 严格模式：不符合用户选定句式的页直接丢弃，避免混合模式的历史人物页混进来
    if (requested === 'couplet' && (mode !== 'couplet' || looksContrast)) {
      warnings.push(`第 ${index + 1} 页不是诗句拆句，已跳过`)
      continue
    }
    if (requested === 'contrast' && (mode !== 'contrast' || !looksContrast)) {
      warnings.push(`第 ${index + 1} 页不是古今对照，已跳过`)
      continue
    }
    if (mode === 'contrast') {
      if (!/大运未到的时候$/.test(t1)) {
        warnings.push(`第 ${index + 1} 页上格应严格写成「人物大运未到的时候」`)
      }
      if (!/^(也只能|也只是)/.test(t2)) {
        warnings.push(`第 ${index + 1} 页下格应以「也只能」或「也只是」开头`)
      }
    } else if (!source) {
      warnings.push(`第 ${index + 1} 页诗句缺少出处，请补 source`)
    }
    const updatedAt = now + pages.length * 2
    pages.push({
      id: uid('cp_'),
      top: { line: t1, visual: visualA, updatedAt, captionMode: mode, source },
      bottom: {
        line: t2,
        visual: visualB,
        updatedAt: updatedAt + 1,
        captionMode: mode,
        source,
      },
    })
  }

  if (pages.length < MIN_CLASSIC_PAGES) {
    throw new Error(
      requested === 'couplet'
        ? `严格诗句模式下只有 ${pages.length} 页合格内容，模型仍写了历史人物对照，请重试`
        : requested === 'contrast'
          ? `严格古今对照模式下只有 ${pages.length} 页合格内容，请重试`
          : `模型只返回了 ${pages.length} 页可用内容，至少要 ${MIN_CLASSIC_PAGES} 页`,
    )
  }

  const title = pick(json.title)
  const publish = sanitizePublish(json.publish) ?? fallbackPublish(pages, title)
  for (const warning of validatePublish(publish, pages)) {
    if (warning.level === 'warn') warnings.push(warning.message)
  }
  return { title, pages, publish, warnings }
}

export interface GenerateClassicScriptOptions {
  textSettings: IllustrationSettings
  sourceText: string
  title?: string
  pageCount?: number
  copyMode?: ClassicCopyMode
  tone?: ClassicTone
  figures?: string[]
  referenceCopy?: string
  signal?: AbortSignal
  trace?: OperationTrace
}

export function buildClassicScriptUserPrompt(options: {
  sourceText: string
  title?: string
  pageCount?: number
  copyMode?: ClassicCopyMode
  tone?: ClassicTone
  figures?: string[]
  referenceCopy?: string
}): string {
  const count = clampClassicPageCount(options.pageCount)
  const mode = options.copyMode ?? 'mixed'
  const tone = options.tone ?? 'wry'
  const figures = (options.figures ?? []).map((item) => item.trim()).filter(Boolean)
  const referenceLabel =
    mode === 'couplet'
      ? '参考文案（只参考诗句的断句和节奏；不要写历史人物对照句，不要照抄原句）：'
      : mode === 'contrast'
        ? '参考文案（只参考对照句的口吻；不要照抄人物和原句）：'
        : '参考文案（只模仿句式、节奏和口吻；不要照抄内容、人物或原句）：'
  return [
    options.title?.trim() ? `原标题/选题：${options.title.trim()}` : '',
    `请输出 ${count} 页，每页上下两格；每格 ${CLASSIC_MIN_CHARS}-${CLASSIC_MAX_CHARS} 字。`,
    `句式：${CLASSIC_MODE_LABELS[mode]}`,
    `口吻：${CLASSIC_TONE_LABELS[tone]}`,
    figures.length > 0 ? `指定人物（contrast 页优先使用）：${figures.join('、')}` : '',
    '整组只讲一个主题；所有页面都围绕标题和原文的核心情绪，不要发散。',
    options.referenceCopy?.trim()
      ? [referenceLabel, options.referenceCopy.trim().slice(0, 1200)].join('\n')
      : '',
    '',
    '原文案/文章：',
    options.sourceText.trim(),
  ]
    .filter(Boolean)
    .join('\n')
}

export async function generateClassicScript(
  options: GenerateClassicScriptOptions,
): Promise<ClassicScriptResult> {
  const sourceText = options.sourceText.trim()
  if (!sourceText) throw new Error('没有可用于写古风双格的文案')
  const base = options.textSettings.textBaseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置正文配图的文本端点')
  const copyMode = options.copyMode ?? 'mixed'
  const choice = await requestChatJson({
    baseUrl: base,
    apiKey: options.textSettings.textApiKey,
    model: options.textSettings.textModel,
    messages: [
      { role: 'system', content: buildClassicSystemPrompt(copyMode) },
      {
        role: 'user',
        content: buildClassicScriptUserPrompt({
          sourceText,
          title: options.title,
          pageCount: options.pageCount,
          copyMode: options.copyMode,
          tone: options.tone,
          figures: options.figures,
          referenceCopy: options.referenceCopy,
        }),
      },
    ],
    temperature: 0.85,
    maxTokens: 8000,
    signal: options.signal,
    trace: options.trace,
  })
  if (choice.finishReason === 'length') {
    options.trace?.event('error', 'parse', '古风双格脚本输出被 max_tokens 截断')
    throw new Error('脚本输出被 max_tokens 截断，请重试或减少页数')
  }
  return parseClassicScript(contentToText(choice.content), {
    pageCount: options.pageCount,
    copyMode,
  })
}
