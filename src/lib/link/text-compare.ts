/** 文字校对比对：纯函数，不依赖模型调用。 */

export interface TextVerifyResult {
  matched: boolean
  missing: string[]
  extra: string[]
  mismatched: Array<{ expected: string; actual: string }>
}

/** 模型报告的字形问题：笔画残缺、粘连或写成形近字时，即使能读通也按错字处理。 */
export interface GlyphIssue {
  char: string
  line?: string
  detail?: string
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

/** 缺行、多行、长度接近的错字行。allowedLines 是允许出现但不参与比对的行（如署名）。 */
export function compareLines(
  expectedLines: string[],
  actualLines: string[],
  allowedLines: string[] = [],
  glyphIssues: GlyphIssue[] = [],
): TextVerifyResult {
  const expected = expectedLines.map((line) => line.trim()).filter(Boolean)
  const actual = actualLines.map((line) => line.trim()).filter(Boolean)
  const expectedKeys = expected.map(normalize)
  const actualKeys = actual.map(normalize)
  const expectedPool = poolOf(expectedKeys)
  const actualPool = poolOf(actualKeys)
  const allowedKeys = allowedLines.map(normalize).filter(Boolean)

  const missing = expected.filter((_, index) => {
    const key = expectedKeys[index] ?? ''
    return key.length > 0 && !actualPool.includes(key)
  })
  const extra = actual.filter((_, index) => {
    const key = actualKeys[index] ?? ''
    return key.length > 0 && !expectedPool.includes(key) && !isAllowedKey(key, allowedKeys)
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
  for (const issue of glyphIssues) {
    const char = issue.char.trim()
    if (!char) continue
    const key = normalize(char)
    if (!key) continue
    const expectedLine =
      expected.find((line) => normalize(line).includes(key)) ?? issue.line?.trim() ?? expected[0] ?? ''
    const detail = issue.detail?.trim().slice(0, 120) ?? ''
    const actual = detail ? `${char}（${detail}）` : `${char}（字形错误）`
    if (mismatched.some((item) => item.expected === expectedLine && item.actual === actual)) continue
    mismatched.push({ expected: expectedLine, actual })
  }

  return {
    matched: missing.length === 0 && extra.length === 0 && mismatched.length === 0,
    missing,
    extra,
    mismatched,
  }
}

function isAllowedKey(key: string, allowedKeys: string[]): boolean {
  return allowedKeys.some(
    (allowedKey) => key === allowedKey || (key.length <= allowedKey.length + 8 && key.includes(allowedKey)),
  )
}

/**
 * 找出不该出现的多余文字：不在期望行、也不是允许的署名。
 * 用于拦截插画内的标签、图示标注、漂浮数字等模型自行补的字。
 */
export function findUnexpectedText(lines: string[], allowed: string[] = []): string[] {
  const allowedKeys = allowed.map(normalize).filter(Boolean)
  const hits: string[] = []
  for (const raw of lines) {
    const key = normalize(raw)
    if (!key) continue
    if (isAllowedKey(key, allowedKeys)) continue
    // 单字、纯标点大多是 OCR 噪声；连续 2 个字母/汉字或 2 位数字以上才算多余文字。
    if (!/[A-Za-z\u4e00-\u9fa5]{2,}/.test(key) && !/\d{2,}/.test(key)) continue
    hits.push(raw.trim())
  }
  return [...new Set(hits)]
}
