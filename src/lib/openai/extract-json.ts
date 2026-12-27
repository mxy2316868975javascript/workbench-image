/** 从模型输出里提取 JSON：容忍代码块、前后解释和截断。 */
import { AppError } from '../errors.ts'

function tryParse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false }
  }
}

/** 代码块内容优先，其次去掉 ``` 标记后的全文。 */
function fenceCandidates(text: string): string[] {
  const out: string[] = []
  const pattern = /```(?:json|JSON)?\s*([\s\S]*?)```/g
  for (const match of text.matchAll(pattern)) {
    const inner = match[1]?.trim()
    if (inner) out.push(inner)
  }
  const stripped = text.replace(/```(?:json|JSON)?/g, '').trim()
  if (stripped) out.push(stripped)
  return out
}

/**
 * 从每个 { 或 [ 起点扫描到配对的结束符。
 * 用栈和字符串状态，避免把字符串里的括号当成结构括号。
 */
function scanBalanced(text: string, start: number): string | null {
  const stack: string[] = []
  let inString = false
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{') stack.push('}')
    else if (char === '[') stack.push(']')
    else if (char === '}' || char === ']') {
      if (stack[stack.length - 1] !== char) return null
      stack.pop()
      if (stack.length === 0) return text.slice(start, index + 1)
    }
  }
  return null
}

function balancedCandidates(text: string): string[] {
  const out: string[] = []
  for (let start = 0; start < text.length; start += 1) {
    const char = text[start]
    if (char !== '{' && char !== '[') continue
    const segment = scanBalanced(text, start)
    if (segment) out.push(segment)
  }
  return out
}

/**
 * 修复被截断的 JSON：记录所有字符串/结构结束的安全点，
 * 从后往前逐个尝试截断并补全剩余闭合符，直到找到能解析的片段。
 */
function repairCandidates(text: string): string[] {
  const start = text.search(/[{[]/)
  if (start < 0) return []
  const source = text.slice(start)
  const stack: string[] = []
  let inString = false
  let escaped = false
  const safePoints: Array<{ index: number; stack: string[] }> = []

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') {
        inString = false
        safePoints.push({ index, stack: [...stack] })
      }
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{') {
      stack.push('}')
      continue
    }
    if (char === '[') {
      stack.push(']')
      continue
    }
    if (char === '}' || char === ']') {
      if (stack[stack.length - 1] !== char) return []
      stack.pop()
      safePoints.push({ index, stack: [...stack] })
    }
  }

  const out: string[] = []
  // 截断可能发生在数字/字面量中间；EOF 本身也作为安全点。
  if (!inString && source.length > 0) {
    safePoints.push({ index: source.length - 1, stack: [...stack] })
  }
  for (let cursor = safePoints.length - 1; cursor >= 0 && out.length < 20; cursor -= 1) {
    const point = safePoints[cursor]
    if (!point) continue
    let cut = source.slice(0, point.index + 1).replace(/[,:\s]+$/, '')
    for (let index = point.stack.length - 1; index >= 0; index -= 1) {
      cut += point.stack[index]
    }
    out.push(cut)
  }
  return out
}

/**
 * 提取 JSON 值。依次尝试：整段、代码块、平衡片段、截断修复。
 * 失败时抛 AppError，detail 里保留原始输出片段。
 */
export function extractJson(raw: string, label = '模型'): unknown {
  const text = raw.trim()
  const candidates = [text, ...fenceCandidates(text), ...repairCandidates(text), ...balancedCandidates(text)]
  for (const candidate of candidates) {
    if (!candidate) continue
    const result = tryParse(candidate)
    if (result.ok) return result.value
  }
  throw new AppError({
    kind: 'validation',
    message: `${label}没有返回可解析的 JSON`,
    detail: raw.slice(0, 800),
  })
}

/** 判断输出里是否已经有完整闭合的 JSON；用于识别 finish=length 时被截断的半截输出。 */
export function hasCompleteJson(raw: string): boolean {
  const text = raw.trim()
  if (!text) return false
  for (const candidate of [text, ...fenceCandidates(text)]) {
    const trimmed = candidate.trim()
    if (!trimmed) continue
    if (tryParse(trimmed).ok) return true
    const start = trimmed.search(/[{[]/)
    if (start < 0) continue
    const segment = scanBalanced(trimmed, start)
    if (segment && tryParse(segment).ok) return true
  }
  return false
}
