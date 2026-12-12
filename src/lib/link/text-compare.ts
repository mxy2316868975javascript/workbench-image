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

/**
 * OCR 常把一行拆成几行、把几行并成一行，或在中间插入 logo 文字。
 * 因此按「归一化字符池」判断：整行是对方池的子串即视为已出现。
 */
function poolOf(keys: string[]): string {
  return keys.join('')
}

/** 缺行、多行、长度接近的错字行。 */
export function compareLines(expectedLines: string[], actualLines: string[]): TextVerifyResult {
  const expected = expectedLines.map((line) => line.trim()).filter(Boolean)
  const actual = actualLines.map((line) => line.trim()).filter(Boolean)
  const expectedKeys = expected.map(normalize)
  const actualKeys = actual.map(normalize)
  const expectedPool = poolOf(expectedKeys)
  const actualPool = poolOf(actualKeys)

  const missing = expected.filter((_, index) => {
    const key = expectedKeys[index] ?? ''
    return key.length > 0 && !actualPool.includes(key)
  })
  const extra = actual.filter((_, index) => {
    const key = actualKeys[index] ?? ''
    return key.length > 0 && !expectedPool.includes(key)
  })
  const mismatched: Array<{ expected: string; actual: string }> = []
  const usedExtra = new Set<number>()

  for (const line of missing) {
    const key = normalize(line)
    const candidate = extra.findIndex((item, index) => {
      if (usedExtra.has(index)) return false
      const actualKey = normalize(item)
      return actualKey.length > 0 && Math.abs(actualKey.length - key.length) <= 2
    })
    if (candidate >= 0) {
      usedExtra.add(candidate)
      mismatched.push({ expected: line, actual: extra[candidate] ?? '' })
    }
  }

  return {
    matched: missing.length === 0 && extra.length === 0 && mismatched.length === 0,
    missing,
    extra,
    mismatched,
  }
}
