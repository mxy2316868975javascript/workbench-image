import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  buildGoldenPrompt,
  buildLinkRawText,
  extractGoldenCopy,
  fallbackGoldenQuotes,
  GOLDEN_BOTTOM_MAX,
  GOLDEN_MAX_QUOTES,
  GOLDEN_TOP_MAX,
  parseGoldenResponse,
} = await import('./golden.ts')

const sampleText = `心理学上有一个真相：只要你把该做的事情做了，你90%的焦虑就会立刻消失。你以为你在担心结果，其实你只是被困在还没开始里。先做五分钟，事情一旦启动，恐惧就会给行动让路。`

test('金句提示词包含数量、长度、忠实原文与 JSON 结构要求', () => {
  const prompt = buildGoldenPrompt({ rawText: sampleText, title: '停止内耗' })
  assert.ok(prompt.includes(`最多 ${GOLDEN_MAX_QUOTES} 组`))
  assert.ok(prompt.includes(`最多不超过 ${GOLDEN_TOP_MAX} 个字`))
  assert.ok(prompt.includes(`最多不超过 ${GOLDEN_BOTTOM_MAX} 个字`))
  assert.ok(prompt.includes('忠实原文'))
  assert.ok(prompt.includes('不编造'))
  assert.ok(prompt.includes('停止内耗'))
  assert.ok(prompt.includes('"quotes"'))
  assert.ok(prompt.includes('先做五分钟'))
})

test('解析金句 JSON：标题回退、长度裁剪、去重、最多 13 组', () => {
  const raw = JSON.stringify({
    title: '',
    quotes: [
      { top: '心理学上有一个真相', bottom: '只要你把该做的事情做了，你90%的焦虑就会立刻消失' },
      { top: '心理学上有一个真相', bottom: '重复的上格应该被丢弃' },
      { top: '答案不在想通之后出现', bottom: '' },
      {
        top: '这是一个特别特别特别特别长的上格金句需要被裁剪到限制字数以内',
        bottom: '这是一个特别特别特别特别长的下格承接句需要被裁剪到限制字数以内',
      },
    ],
  })
  const parsed = parseGoldenResponse(raw, { rawText: sampleText })
  assert.equal(parsed.title, '心理学上有一个真相')
  assert.equal(parsed.quotes.length, 3)
  assert.equal(parsed.quotes[0]?.top, '心理学上有一个真相')
  assert.equal(parsed.quotes[0]?.bottom.length <= GOLDEN_BOTTOM_MAX, true)
  assert.ok(parsed.quotes[1]?.top === '答案不在想通之后出现')
  assert.ok(parsed.quotes[1]?.bottom.length > 0)
  assert.ok(parsed.quotes[2]?.top.length <= GOLDEN_TOP_MAX)
  assert.ok(parsed.quotes[2]?.bottom.length <= GOLDEN_BOTTOM_MAX)
  assert.deepEqual(
    parsed.quotes.map((quote) => quote.index),
    [0, 1, 2],
  )

  const limited = parseGoldenResponse(
    JSON.stringify({
      quotes: Array.from({ length: 20 }, (_, index) => ({
        top: `第${index + 1}句金句`,
        bottom: `第${index + 1}句承接`,
      })),
    }),
    { rawText: sampleText },
  )
  assert.equal(limited.quotes.length, GOLDEN_MAX_QUOTES)
})

test('解析金句优先沿用用户标题；没有可用金句时抛错', () => {
  const raw = JSON.stringify({ title: '模型标题', quotes: [{ top: '先做五分钟', bottom: '事情一旦启动就会前进' }] })
  assert.equal(parseGoldenResponse(raw, { rawText: sampleText, title: '我的标题' }).title, '我的标题')
  assert.throws(() => parseGoldenResponse('{"quotes":[]}', { rawText: sampleText }), /金句/)
  assert.throws(() => parseGoldenResponse('not json', { rawText: sampleText }))
})

test('本地兜底拆句：两两配对、裁剪长度、空文本也能兜底', () => {
  const quotes = fallbackGoldenQuotes(sampleText)
  assert.ok(quotes.length >= 1 && quotes.length <= GOLDEN_MAX_QUOTES)
  assert.ok(quotes.every((quote) => quote.top.length <= GOLDEN_TOP_MAX && quote.bottom.length <= GOLDEN_BOTTOM_MAX))
  assert.ok(quotes.every((quote) => quote.top && quote.bottom))
  assert.equal(new Set(quotes.map((quote) => quote.top)).size, quotes.length)
  assert.equal(fallbackGoldenQuotes('   ').length, 1)
})

test('未配置文本模型时 extractGoldenCopy 使用本地拆句兜底', async () => {
  const result = await extractGoldenCopy({ rawText: sampleText, title: '停止内耗的真相' })
  assert.equal(result.title, '停止内耗的真相')
  assert.ok(result.quotes.length >= 1)
  assert.ok(result.warnings.some((warning) => warning.includes('未配置文本模型')))
  assert.equal(result.model, '本地兜底')
  await assert.rejects(() => extractGoldenCopy({ rawText: '   ' }), /请先粘贴完整文案/)
})

test('合并链接素材：标题、正文、标签与原图 OCR 按顺序去重', () => {
  const source = {
    platform: 'xhs',
    url: 'https://www.xiaohongshu.com/explore/demo',
    resolvedUrl: '',
    contentId: 'demo',
    title: '心理学上有一个真相',
    author: '作者',
    authorId: '',
    publishedAt: '',
    stats: {},
    tags: ['内耗', '#情绪管理'],
    caption: '  只要你把该做的事情做了，你90%的焦虑就会立刻消失。  ',
    imageUrls: ['https://example.com/1.jpg'],
    coverUrl: '',
    videoUrl: '',
  }
  const merged = buildLinkRawText({
    source,
    ocrItems: [
      { top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' },
      { top: '你90%的焦虑就会立刻消失', bottom: '你以为你在担心结果' },
      { top: '  ', bottom: '' },
    ],
  })
  assert.equal(
    merged,
    [
      '心理学上有一个真相',
      '只要你把该做的事情做了，你90%的焦虑就会立刻消失。',
      '#内耗 #情绪管理',
      '只要你把该做的事情做了',
      '你90%的焦虑就会立刻消失',
      '你以为你在担心结果',
    ].join('\n'),
  )
  const textOnly = buildLinkRawText({ source: { ...source, caption: '', tags: [] } })
  assert.equal(textOnly, '心理学上有一个真相')
  const imageOnly = buildLinkRawText({
    source: { ...source, title: '', caption: '', tags: [] },
    ocrItems: [{ top: '只有图里的话', bottom: '和下一句' }],
  })
  assert.equal(imageOnly, '只有图里的话\n和下一句')
})
