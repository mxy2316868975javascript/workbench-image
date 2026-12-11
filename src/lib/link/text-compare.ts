/** 文字校对比对：纯函数，不依赖模型调用。 */

export interface TextVerifyResult {
  matched: boolean
  missing: string[]
  extra: string[]
  mismatched: Array<{ expected: string; actual: string }>
}

function normalize(value: string): string {
  return value.replace(/[\s.,!?;:'"()[\]{}<>《》〈〉【】（）「」『』·…—\-—，。！？、；：""'']/g, '').toLowerCase()
}

/** 缺行、多行、长度接近的错字行。 */
export function compareLines(expectedLines: string[], actualLines: string[]): TextVerifyResult {
  const expected = expectedLines.map((line) => line.trim()).filter(Boolean)
  const actual = actualLines.map((line) => line.trim()).filter(Boolean)
  const actualKeys = new Set(actual.map(normalize))
  const expectedKeys = new Set(expected.map(normalize))
  const missing = expected.filter((line) => !actualKeys.has(normalize(line)))
  const extra = actual.filter((line) => !expectedKeys.has(normalize(line)))
  const mismatched: Array<{ expected: string; actual: string }> = []

  for (const line of missing) {
    const key = normalize(line)
    const candidate = actual.find((item) => {
      const actualKey = normalize(item)
      return actualKey.length > 0 && !expectedKeys.has(actualKey) && Math.abs(actualKey.length - key.length) <= 2
    })
    if (candidate) mismatched.push({ expected: line, actual: candidate })
  }

  return {
    matched: missing.length === 0 && extra.length === 0 && mismatched.length === 0,
    missing,
    extra,
    mismatched,
  }
}
