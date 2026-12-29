/** 角色一致性评分：把参考图和候选图交给视觉模型，返回 0-100 分和问题点。 */
import { type ConsistencyScore, parseScoreResponse } from './consistency-parse.ts'
import { resizeDataUrl } from './image-data'
import { type ChatContentPart, chatText, type OpenAIEndpoint } from './openai'

export type { ConsistencyScore } from './consistency-parse.ts'

interface ScoreOptions {
  endpoint: OpenAIEndpoint
  model: string
  references: string[]
  candidates: string[]
  signal?: AbortSignal
}

const SYSTEM_PROMPT = `你是角色一致性检查器。只比较参考图和候选图中的角色外貌，不评价构图和画风。
重点检查：脸型、五官/喙形、发型或呆毛、配色、服装结构、标志物、体型比例。
只输出 JSON，不要 Markdown、解释或多余字段：
{"scores":[{"index":0,"score":0,"issues":["具体差异"]}]}
score 为 0-100；没有明显差异给 90 以上；只有轻微差异给 70-89；换脸、换配色、换服装给 60 以下。`

/**
 * 一次请求给最多 4 张候选打分，避免每张单独调用。
 * 文本端点未配置、模型不支持视觉或请求失败时返回全 null，不阻塞生成。
 */
export async function scoreCandidates({
  endpoint,
  model,
  references,
  candidates,
  signal,
}: ScoreOptions): Promise<Array<ConsistencyScore | null>> {
  if (!model.trim() || references.length === 0 || candidates.length === 0) {
    return Array.from({ length: candidates.length }, () => null)
  }

  const refs = await Promise.all(references.slice(0, 3).map((src) => resizeDataUrl(src, 640)))
  const cands = await Promise.all(candidates.slice(0, 4).map((src) => resizeDataUrl(src, 640)))

  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: `参考图 ${refs.length} 张，候选图 ${cands.length} 张。请按候选顺序逐张打分。`,
    },
  ]
  refs.forEach((src, index) => {
    content.push({ type: 'text', text: `参考图 ${index + 1}` })
    content.push({ type: 'image_url', image_url: { url: src, detail: 'low' } })
  })
  cands.forEach((src, index) => {
    content.push({ type: 'text', text: `候选图 ${index + 1}` })
    content.push({ type: 'image_url', image_url: { url: src, detail: 'low' } })
  })

  try {
    const result = await chatText(
      endpoint,
      {
        model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content },
        ],
        maxTokens: 500,
        temperature: 0.1,
        extra: { thinking: { type: 'disabled' } },
      },
      // 多图打分的首个 token 可能要等视觉预填充，连接超时放宽到 60 秒。
      { signal, logLabel: '角色一致性评分', connectTimeoutMs: 60_000, idleTimeoutMs: 180_000 },
    )
    return parseScoreResponse(result.content, candidates.length)
  } catch {
    return Array.from({ length: candidates.length }, () => null)
  }
}

export async function scoreImage(
  endpoint: OpenAIEndpoint,
  model: string,
  references: string[],
  candidate: string,
  signal?: AbortSignal,
): Promise<ConsistencyScore | null> {
  const [score] = await scoreCandidates({ endpoint, model, references, candidates: [candidate], signal })
  return score ?? null
}
