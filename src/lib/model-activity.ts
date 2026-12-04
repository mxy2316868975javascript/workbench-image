/**
 * 模型调用的里程碑事件。零依赖、只在内存里广播，供 footer 调用日志订阅。
 * 只记录任务名、模型、耗时和结果量，不碰提示词正文。
 */

export type ActivityKind = 'chat' | 'image'

export type ActivityPhase = 'start' | 'first-token' | 'progress' | 'done' | 'error' | 'aborted'

export type ActivityTone = 'muted' | 'accent' | 'success' | 'danger' | 'warn'

export interface ModelUsageSummary {
  promptTokens?: number
  completionTokens?: number
  reasoningTokens?: number
  totalTokens?: number
  inputTokens?: number
  outputTokens?: number
}

export interface ModelActivity {
  id: string
  /** 事件发生时间，毫秒时间戳 */
  at: number
  kind: ActivityKind
  phase: ActivityPhase
  /** 调用方给的业务名，例如「情绪曲线」「第 3 格候选图」 */
  label?: string
  model: string
  elapsedMs?: number
  /** 图片已完成的张数 */
  count?: number
  /** 文本结果的字数 */
  chars?: number
  /** 思考内容的字数；用于判断是不是 reasoning 吃满预算 */
  reasoningChars?: number
  /** 上游 finish_reason；length 表示被截断 */
  finishReason?: string | null
  /** 文本或图片 token 用量；端点不返回时为空 */
  usage?: ModelUsageSummary
  /** HTTP 状态码，仅失败时有 */
  status?: number
  message?: string
}

export interface ActivityText {
  text: string
  meta: string
  tone: ActivityTone
}

type Listener = (entry: ModelActivity) => void

const listeners = new Set<Listener>()

/** 记录一条里程碑；监听器异常不影响调用方。 */
export function recordActivity(entry: Omit<ModelActivity, 'id' | 'at'>): void {
  const full: ModelActivity = { ...entry, id: crypto.randomUUID(), at: Date.now() }
  for (const listener of listeners) {
    try {
      listener(full)
    } catch {
      // 日志消费方出错不应打断模型调用
    }
  }
}

export function subscribeActivity(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function seconds(ms: number | undefined): string {
  if (ms === undefined) return ''
  return `${(ms / 1000).toFixed(1)}s`
}

function metaOf(entry: ModelActivity, extra?: string | null): string {
  return [seconds(entry.elapsedMs), extra].filter(Boolean).join(' · ')
}

/** 把结构化事件翻成人话。文案只在这里改，UI 不拼句子。 */
export function describeActivity(entry: ModelActivity): ActivityText {
  const model = entry.model || '模型'
  const label = entry.label?.trim()

  switch (entry.phase) {
    case 'start':
      if (entry.kind === 'chat') {
        return {
          text: label ? `正在让 ${model} 处理「${label}」` : `正在等 ${model} 回应`,
          meta: '计时中',
          tone: 'accent',
        }
      }
      return { text: label ? `正在生成「${label}」` : '正在生成配图', meta: '计时中', tone: 'accent' }

    case 'first-token':
      return {
        text: entry.kind === 'chat' ? '已开始返回内容' : '第一张预览已出来',
        meta: seconds(entry.elapsedMs),
        tone: 'muted',
      }

    case 'progress':
      return {
        text: `已出 ${entry.count ?? 0} 张，继续生成`,
        meta: seconds(entry.elapsedMs),
        tone: 'muted',
      }

    case 'done': {
      if (entry.kind === 'chat') {
        const chars = entry.chars ?? 0
        const reasoningChars = entry.reasoningChars ?? 0
        const text =
          chars > 0 ? `回复完成，${chars} 字` : reasoningChars > 0 ? '只返回了思考内容，正文为空' : '回复完成，0 字'
        const details = [
          model,
          reasoningChars > 0 ? `思考 ${reasoningChars} 字` : '',
          entry.usage
            ? `推理 ${entry.usage.reasoningTokens ?? 0} tok / 输出 ${entry.usage.completionTokens ?? 0} tok`
            : '',
          entry.finishReason ? `finish=${entry.finishReason}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
        return { text, meta: metaOf(entry, details), tone: chars > 0 ? 'success' : 'warn' }
      }
      return { text: `${entry.count ?? 0} 张图已生成`, meta: metaOf(entry, model), tone: 'success' }
    }

    case 'error':
      return {
        // 上游 message 本身已经是人话（例如「网络请求失败：…」），不再套一层「调用失败」
        text: entry.message ?? '调用失败，原因未知',
        meta: metaOf(entry, entry.status ? `HTTP ${entry.status}` : null),
        tone: 'danger',
      }

    case 'aborted':
      return { text: '已取消这次调用', meta: seconds(entry.elapsedMs), tone: 'warn' }
  }
}
