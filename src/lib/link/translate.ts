/** 英文翻译：把中文标题、段落、标签和每图文字行翻译成英文。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { type ChatJsonProgress, chatJson } from '../openai/json.ts'
import { scrubAuthorText, stripAuthorLines } from './author-filter.ts'
import { assertTranslationComplete, parseTranslation } from './translate-parse.ts'
import type { LinkAnalysis, LinkSource, LinkTranslation } from './types'

export { parseTranslation } from './translate-parse.ts'

const TRANSLATE_SYSTEM_PROMPT = `你在把中文图文内容翻译成英文。
用户会给你标题、正文段落（带 id）、标签、摘要、观察，以及每张图的画面描述和文字行（带 index）。
只输出 JSON：
{
  "title": "英文标题",
  "paragraphs": [{"id": "段落 id", "text": "英文翻译"}],
  "tags": ["english keyword"],
  "summary": "英文摘要",
  "insights": ["英文观察"],
  "imageLines": {"0": ["line 1", "line 2"]},
  "imageIllustrations": {"0": "English illustration description"}
}
规则：
- 忠实翻译，不增删信息，不解释。
- 标题简洁，适合作为图片标题。
- 标签翻译成英文关键词，不带 #。
- imageLines 必须逐行翻译，行数和顺序与输入一致，不要合并、拆分或省略。
- imageIllustrations 把画面描述翻译成英文，保留主体、构图和配色信息，不要重复文字行。
- 只输出 JSON，不要 Markdown 代码块或解释。`

export async function translateLinkContent(input: {
  source: LinkSource
  noteContent: {
    segments: Array<{ id: string; text: string; selected: boolean }>
  }
  plans: Array<{ index: number; illustration: string; textLines: string[] }>
  analysis: LinkAnalysis | null
  /** 源笔记里的作者名和账号，翻译前后都过滤掉 */
  authorTerms?: string[]
  /** 中文标题覆盖，默认用 source.title */
  sourceTitle?: string
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<LinkTranslation> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法翻译' })
  }

  const terms = input.authorTerms ?? []
  const segments = input.noteContent.segments
    .filter((segment) => segment.selected && segment.text.trim())
    .map((segment) => ({ ...segment, text: scrubAuthorText(segment.text, terms) }))
    .filter((segment) => segment.text)
  const imageLines = input.plans.map((plan) => ({
    index: plan.index,
    illustration: scrubAuthorText(plan.illustration.trim(), terms),
    lines: stripAuthorLines(plan.textLines, input.source.author, terms).slice(0, 40),
  }))

  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `标题：${input.sourceTitle?.trim() || input.source.title || '未提供'}`,
        `标签：${
          input.source.tags.length > 0
            ? input.source.tags
                .map((tag) => scrubAuthorText(tag, terms))
                .filter(Boolean)
                .join('、')
            : '无'
        }`,
        `摘要：${scrubAuthorText(input.analysis?.summary || '', terms) || '无'}`,
        `观察：${
          (input.analysis?.insights ?? [])
            .map((item) => scrubAuthorText(item, terms))
            .filter(Boolean)
            .join('；') || '无'
        }`,
        '正文段落：',
        segments.map((segment) => `- [${segment.id}] ${segment.text}`).join('\n') || '无',
        '每图画面与文字：',
        imageLines
          .map(
            (image) =>
              `第 ${image.index + 1} 张：\n画面：${image.illustration || '无'}\n文字：\n${
                image.lines.map((line) => `- ${line}`).join('\n') || '无'
              }`,
          )
          .join('\n'),
      ].join('\n'),
    },
  ]
  const messages: ChatMessage[] = [
    { role: 'system', content: TRANSLATE_SYSTEM_PROMPT },
    { role: 'user', content },
  ]

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl },
    {
      model: ENDPOINTS.text.model,
      messages,
      temperature: 0.2,
      maxTokens: 12_000,
      stream: true,
    },
    {
      baseMaxTokens: 12_000,
      maxMaxTokens: 24_000,
      retryPrompt: '上次输出不完整或被截断。请输出完整的 JSON，覆盖所有段落和每张图的文字行，不要省略。',
      parse: (raw) => {
        const parsed = parseTranslation(
          raw,
          imageLines.map((image) => image.index),
          terms,
        )
        assertTranslationComplete(parsed, {
          paragraphIds: segments.map((segment) => segment.id),
          lineCounts: Object.fromEntries(imageLines.map((image) => [image.index, image.lines.length])),
          illustrationIndexes: imageLines.filter((image) => image.illustration).map((image) => image.index),
        })
        return parsed
      },
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·英文翻译',
    },
  )
  return result.data
}
