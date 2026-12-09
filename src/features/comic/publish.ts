/** 小红书封面：独立 3:4 主视觉，标题由成页渲染器后期叠加。 */

import type { ComicDraft } from '@/lib/comic'
import { resolveCastReferences } from '@/lib/comicCast'
import type { ComicImageRecord } from '@/lib/db/types'
import { ENDPOINTS } from '@/lib/endpoints'
import { AppError } from '@/lib/errors'
import { imageToDataUrl, streamImage } from '@/lib/openai'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '@/lib/openai/timeouts'
import { persistComicImage } from './persistCandidate'

export interface CoverPromptOptions {
  title?: string
  hook?: string
}

/** 3:4 封面 prompt：角色 + 选题气质 + 强姿态，顶部留标题区。 */
export function buildCoverPrompt(draft: ComicDraft, options: CoverPromptOptions = {}): string {
  const english = draft.contentLanguage === 'en'
  const characters = draft.cast
    .map((member, index) => {
      const description = member.description.trim()
      if (!description) return ''
      const name = member.name.trim() || (english ? `Character ${index + 1}` : `角色${index + 1}`)
      return english ? `${name}: ${description}` : `${name}：${description}`
    })
    .filter(Boolean)
  const title = options.title?.trim() || draft.publish.title.trim()
  const hook = options.hook?.trim() || draft.publish.caption.trim().slice(0, 120)

  if (english) {
    return [
      draft.style.trim(),
      characters.length > 0 ? `[Characters]\n${characters.join('\n')}` : '',
      title || hook
        ? `[Cover copy]\n${title ? `Title: ${title}\n` : ''}${hook ? `Mood: ${hook}\n` : ''}Use it only as mood and performance guidance; do not render text.`
        : '',
      '[Visual]\n3:4 vertical cover. The character occupies the lower half, holding a strong pose that reads the emotion at a glance; the background follows the project art style, simple but with context.',
      '[Performance]\nGive the pose a clear center of gravity and visible hands; do not hide hands in sleeves; keep the expression specific; avoid symmetrical standing; use a 3/4 angle or a mid-action pose.',
      '[Layout]\nLeave about 30% clean empty space at the top for the title overlay; keep the subject centered and slightly lower.',
      'No text, letters, numbers, speech bubbles, watermarks, or logos in the artwork.',
      'Keep the character’s face, palette, and signature props consistent with the reference; do not add other characters.',
      `Avoid: ${draft.imageOptions.negativePrompt.trim() || 'text, watermarks, extra limbs, a second character'}`,
    ]
      .filter(Boolean)
      .join('\n')
  }

  return [
    draft.style.trim(),
    characters.length > 0 ? `[角色]\n${characters.join('\n')}` : '',
    title || hook
      ? `[封面文案]\n${title ? `标题：${title}\n` : ''}${hook ? `氛围：${hook}\n` : ''}只作为氛围和表演依据，不要把文字画进图里。`
      : '',
    '[画面]\n3:4 竖版小红书封面，角色占据画面下半部，摆出一个能一眼读出情绪的强姿态；背景延续项目画风，简洁但有情境。',
    '[表演]\n动作要有明确重心和手部参与，手不要缩在袖子里；表情要具体；不要对称站桩；用 3/4 侧或动作中段。',
    '[版面]\n顶部预留约 30% 的干净空白区域，供后期叠加标题；主体居中偏下。',
    '画面中不要出现任何文字、字母、数字、对话气泡、水印、logo。',
    '角色外貌与参考图一致；不要改变脸型、配色和标志物；不要增加其他角色。',
    `不要出现：${draft.imageOptions.negativePrompt.trim() || '文字、水印、多余肢体、第二角色'}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export interface GenerateCoverResult {
  record: ComicImageRecord
  url: string
  prompt: string
}

export interface GenerateCoverInput {
  projectId: string
  draft: ComicDraft
  signal?: AbortSignal
  logLabel?: string
}

/** 生成一张封面并落成项目级 comicImages(kind='cover')。 */
export async function generateCover(input: GenerateCoverInput): Promise<GenerateCoverResult> {
  const { projectId, draft, signal } = input
  if (!draft.cast.some((member) => member.description.trim())) {
    throw new AppError({ kind: 'validation', message: '先给项目添加一个角色，再生成封面' })
  }

  const prompt = buildCoverPrompt(draft)
  const castReferences = await resolveCastReferences(draft.cast)
  const references = Array.from(castReferences.values())
    .flatMap((urls) => urls.slice(0, 2))
    .slice(0, 3)
  const quality = draft.quality === 'auto' ? 'high' : draft.quality

  let image: { url: string; seed: number | null } | null = null
  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size: '1024x1536',
      quality,
      outputFormat: 'png',
      partialImages: 0,
      referenceImages: references.length
        ? references.map((dataUrl, index) => ({ dataUrl, name: `cover-reference-${index + 1}.webp` }))
        : undefined,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: references.length && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
      negativePrompt: draft.imageOptions.negativePrompt.trim() || undefined,
    },
    {
      signal,
      connectTimeoutMs: IMAGE_CONNECT_TIMEOUT_MS,
      idleTimeoutMs: IMAGE_IDLE_TIMEOUT_MS,
      logLabel: input.logLabel ?? '小红书封面',
    },
  )

  for await (const event of events) {
    if (event.type !== 'completed') continue
    const url = imageToDataUrl(event.image)
    if (!url) continue
    image = { url, seed: event.image.seed }
    break
  }

  if (!image) {
    throw new AppError({ kind: 'http', message: '封面端点没有返回可用图片' })
  }

  const saved = await persistComicImage({
    projectId,
    kind: 'cover',
    source: image.url,
    prompt,
    negativePrompt: draft.imageOptions.negativePrompt,
    seed: image.seed,
  })
  if (!saved.ok) {
    throw new AppError({ kind: 'storage', message: `封面保存失败：${saved.message}` })
  }
  return { record: saved.record, url: image.url, prompt }
}
