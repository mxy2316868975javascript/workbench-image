/** 自定义 OpenAI 兼容端点的公共类型：对外 camelCase，请求层再转 snake_case。 */

export interface OpenAIEndpoint {
  /** 例如 https://api.openai.com/v1 或 /api/relay-text/v1 */
  baseUrl: string
  /** 为空时不发 Authorization；只应存在内存或本地存储，不写进日志 */
  apiKey?: string
  /** 额外请求头，可覆盖默认头（例如 Azure 的 api-key） */
  headers?: Record<string, string>
}

export interface StreamOptions {
  /** 外部取消信号；触发后抛 kind 为 aborted 的 AppError */
  signal?: AbortSignal
  /** 等待响应头的超时，默认 30 秒 */
  connectTimeoutMs?: number
  /** 流中两个数据块之间的最长空闲，默认 180 秒 */
  idleTimeoutMs?: number
  /** 调用日志里显示的业务名，例如「情绪曲线」。不参与请求。 */
  logLabel?: string
  /** 收到流式 delta 时回调，用于驱动真实进度；不传不影响请求。 */
  onDelta?: (delta: { content?: string; reasoning?: string }) => void
}

export type ChatRole = 'system' | 'user' | 'assistant' | 'developer' | 'tool'

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } }

export interface ChatMessage {
  role: ChatRole
  content: string | ChatContentPart[]
  name?: string
  toolCallId?: string
}

export interface ChatRequest {
  model: string
  messages: ChatMessage[]
  temperature?: number
  topP?: number
  maxTokens?: number
  stop?: string | string[]
  /** 默认 true；视觉/结构化这类一次性 JSON 可以设 false，避开慢速流式网关 */
  stream?: boolean
  /** 为 true 时发送 stream_options.include_usage；部分兼容端点不认识该字段 */
  includeUsage?: boolean
  /** 透传给端点的额外字段，最后合并，可覆盖上面的值 */
  extra?: Record<string, unknown>
}

export interface Usage {
  promptTokens: number
  completionTokens: number
  /** completion tokens 中用于 reasoning 的部分；部分端点不返回 */
  reasoningTokens?: number
  totalTokens: number
}

export interface ChatResult {
  content: string
  reasoning: string
  usage: Usage | null
  finishReason: string | null
}

export type ChatStreamEvent =
  | { type: 'content'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'usage'; usage: Usage }
  | { type: 'finish'; reason: string }
  | { type: 'done' }

export type ImageQuality = 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'auto'
export type ImageBackground = 'auto' | 'transparent' | 'opaque'
export type ImageOutputFormat = 'png' | 'jpeg' | 'webp'
/** edits：标准 multipart /images/edits；generations：把 image 数组塞进 JSON 请求体 */
export type ImageReferenceMode = 'edits' | 'generations'

/** 参考图统一用 data URL 传入，避免把本地文件路径暴露给请求层。 */
export interface ReferenceImage {
  dataUrl: string
  name?: string
  mimeType?: string
}

export interface ImageRequest {
  model: string
  prompt: string
  n?: number
  size?: string
  quality?: ImageQuality
  background?: ImageBackground
  outputFormat?: ImageOutputFormat
  outputCompression?: number
  moderation?: 'auto' | 'low'
  /** 0-3；不传则用端点默认值 */
  partialImages?: number
  /** 有值时走图生图；为空仍走纯文生图 */
  referenceImages?: ReferenceImage[]
  /** 默认 edits；中转只认 JSON image 字段时改成 generations */
  referenceMode?: ImageReferenceMode
  /** 参考图保真度，只在 edits 模式发送 */
  inputFidelity?: 'low' | 'high'
  /** 部分中转支持固定随机种子；不支持时会被忽略或报错 */
  seed?: number
  /** 负向词；按 negative_prompt 发送，部分中转使用 negative */
  negativePrompt?: string
  /** 局部重绘蒙版，白色为重绘区域；只在 edits 模式有效 */
  mask?: ReferenceImage
  /** 透传给端点的额外字段，最后合并，可覆盖上面的值 */
  extra?: Record<string, unknown>
}

export interface GeneratedImage {
  b64Json: string | null
  url: string | null
  revisedPrompt: string | null
  outputFormat: string | null
  size: string | null
  background: string | null
  quality: string | null
  seed: number | null
}

export interface ImageUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  textTokens: number | null
  imageTokens: number | null
}

export interface ImageResult {
  images: GeneratedImage[]
  usage: ImageUsage | null
}

export type ImageStreamEvent =
  | { type: 'partial'; index: number; image: GeneratedImage }
  | { type: 'completed'; image: GeneratedImage; usage: ImageUsage | null }
  | { type: 'done' }
