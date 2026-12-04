/** 纯解析逻辑：不依赖浏览器，方便 Node 测试。 */
export interface ConsistencyScore {
  score: number
  issues: string[]
}

function extractJson(raw: string): unknown {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    return JSON.parse(text)
  } catch {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

function clampScore(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(100, Math.round(value)))
}

/** 解析模型返回；按候选数量补齐 null，坏字段不阻塞其他候选。 */
export function parseScoreResponse(raw: string, expected: number): Array<ConsistencyScore | null> {
  const parsed = extractJson(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return Array.from({ length: expected }, () => null)
  }
  const scores = (parsed as Record<string, unknown>).scores
  if (!Array.isArray(scores)) return Array.from({ length: expected }, () => null)

  const result: Array<ConsistencyScore | null> = Array.from({ length: expected }, () => null)
  for (const [fallbackIndex, item] of scores.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const index = typeof record.index === 'number' && Number.isInteger(record.index) ? record.index : fallbackIndex
    if (index < 0 || index >= expected) continue
    const score = clampScore(record.score)
    if (score === null) continue
    const issues = Array.isArray(record.issues)
      ? record.issues.filter((issue): issue is string => typeof issue === 'string').map((issue) => issue.slice(0, 120))
      : []
    result[index] = { score, issues }
  }
  return result
}
