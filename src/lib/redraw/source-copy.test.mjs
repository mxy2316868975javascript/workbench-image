import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const { parseSourceAnalysisJson } = await import('./ocr.ts')
const {
  REDRAW_COPY_MAX,
  buildSourceCopyItems,
  clipCopyText,
  extractTwoPanelPair,
  fallbackPairsForAnalysis,
  normalizeCopyText,
  parseConvertedPairsJson,
  remapCopyIndexRecord,
  remapCopySlotRecord,
  replaceSourceCopyItems,
} = await import('./source-copy.ts')

function analysis(imageIndex, layout, blocks) {
  return { imageIndex, layout, blocks, confidence: 0.9 }
}

test('来源识别解析：按 order 排序文本块，仅双格保留角色', () => {
  const parsed = parseSourceAnalysisJson(
    JSON.stringify({
      layout: 'two-panel',
      blocks: [
        { order: 2, role: 'bottom', text: '下格文字' },
        { order: 1, role: 'top', text: '上格文字' },
      ],
      confidence: 0.92,
    }),
    1,
  )
  assert.equal(parsed.imageIndex, 1)
  assert.equal(parsed.layout, 'two-panel')
  assert.equal(parsed.blocks[0]?.text, '上格文字')
  assert.equal(parsed.blocks[0]?.role, 'top')
  assert.equal(parsed.blocks[1]?.role, 'bottom')
  assert.equal(parsed.confidence, 0.92)

  const inferred = parseSourceAnalysisJson(
    JSON.stringify({ layout: 'unknown', blocks: [{ text: '上' }, { text: '下' }], confidence: 2 }),
  )
  assert.equal(inferred.layout, 'multi')
  assert.equal(inferred.confidence, 1)

  const withRoles = parseSourceAnalysisJson(
    JSON.stringify({
      layout: 'unknown',
      blocks: [
        { role: 'top', text: '上' },
        { role: 'bottom', text: '下' },
      ],
    }),
  )
  assert.equal(withRoles.layout, 'two-panel')

  const single = parseSourceAnalysisJson(
    JSON.stringify({ layout: 'single', blocks: [{ role: 'top', text: '只有一页' }] }),
  )
  assert.equal(single.layout, 'single')
  assert.equal('role' in (single.blocks[0] ?? {}), false)

  const none = parseSourceAnalysisJson(JSON.stringify({ layout: 'none', blocks: [] }))
  assert.equal(none.layout, 'none')
  assert.equal(none.blocks.length, 0)
  assert.throws(() => parseSourceAnalysisJson('{}'), /缺少版式或文字块/)
})

test('双格直出：完整上下格返回原样文案，缺一格交给自动拆解', () => {
  const pair = extractTwoPanelPair(
    analysis(0, 'two-panel', [
      { order: 1, role: 'top', text: '上格' },
      { order: 2, role: 'bottom', text: '下格' },
    ]),
  )
  assert.deepEqual(pair, { top: '上格', bottom: '下格', inferredBottom: false })
  assert.equal(extractTwoPanelPair(analysis(0, 'two-panel', [{ order: 1, role: 'top', text: '只有上格' }])), null)
  assert.equal(
    extractTwoPanelPair(
      analysis(0, 'single', [
        { order: 1, text: '单格' },
        { order: 2, text: '第二段' },
      ]),
    ),
    null,
  )
})

test('本地兜底：单格一句补写下格，多格按顺序两两配对', () => {
  const single = fallbackPairsForAnalysis(analysis(0, 'single', [{ order: 1, text: '每天进步一点点。' }]))
  assert.equal(single.length, 1)
  assert.equal(single[0]?.top, '每天进步一点点。')
  assert.ok(single[0]?.bottom.length > 0)
  assert.equal(single[0]?.inferredBottom, true)

  const multi = fallbackPairsForAnalysis(analysis(0, 'multi', [{ order: 1, text: '第一句。第二句。第三句。' }]))
  assert.equal(multi.length, 2)
  assert.equal(multi[0]?.top, '第一句。')
  assert.equal(multi[0]?.bottom, '第二句。')
  assert.equal(multi[0]?.inferredBottom, false)
  assert.equal(multi[1]?.top, '第三句。')
  assert.equal(multi[1]?.inferredBottom, true)
})

test('拆解结果解析：支持 pairs 包装、null 来源与过滤空上格', () => {
  const pairs = parseConvertedPairsJson(
    JSON.stringify({
      pairs: [
        { sourceImageIndex: 1, top: '上格一', bottom: '下格一', inferredBottom: true },
        { sourceImageIndex: null, top: '链接上格', bottom: '链接下格' },
        { sourceImageIndex: 0, top: '   ', bottom: '无效' },
      ],
    }),
  )
  assert.equal(pairs.length, 2)
  assert.deepEqual(pairs[0], { sourceImageIndex: 1, top: '上格一', bottom: '下格一', inferredBottom: true })
  assert.equal(pairs[1]?.sourceImageIndex, null)
  const arrayPairs = parseConvertedPairsJson(
    JSON.stringify([{ sourceImageIndex: 0, top: '数组上格', bottom: '数组下格' }]),
  )
  assert.equal(arrayPairs.length, 1)
})

test('全双格来源直接产出原样双格，不调用拆解模型', async () => {
  const source = { title: '标题', caption: '', tags: [] }
  const result = await buildSourceCopyItems({
    source,
    analyses: [
      analysis(0, 'two-panel', [
        { order: 1, role: 'top', text: '第一组上格' },
        { order: 2, role: 'bottom', text: '第一组下格' },
      ]),
      analysis(1, 'two-panel', [
        { order: 1, role: 'top', text: '第二组上格是一个特别特别长的标题文字需要完整保留不能截断' },
        { order: 2, role: 'bottom', text: '第二组下格也是完整保留的长句，不能按字数裁剪' },
      ]),
    ],
  })
  assert.equal(result.copy.length, 2)
  assert.equal(result.copy[0]?.index, 0)
  assert.equal(result.copy[0]?.top, '第一组上格')
  assert.equal(result.copy[0]?.sourceImageIndex, 0)
  assert.equal(result.copy[0]?.sourceLayout, 'two-panel')
  assert.equal(result.copy[0]?.origin, 'original')
  assert.equal(result.copy[0]?.inferredBottom, false)
  assert.equal(result.copy[1]?.sourceImageIndex, 1)
  assert.equal(result.copy[1]?.top, '第二组上格是一个特别特别长的标题文字需要完整保留不能截断')
  assert.equal(result.copy[1]?.bottom, '第二组下格也是完整保留的长句，不能按字数裁剪')
  assert.deepEqual(result.warnings, [])
})

test('混合来源：双格原样保留，单格自动拆解，无字图跳过（模型不可用时走本地兜底）', async () => {
  const result = await buildSourceCopyItems({
    source: { title: '测试标题', caption: '正文', tags: ['标签'] },
    analyses: [
      analysis(0, 'two-panel', [
        { order: 1, role: 'top', text: '双格上' },
        { order: 2, role: 'bottom', text: '双格下' },
      ]),
      analysis(1, 'single', [{ order: 1, text: '只有一句话。' }]),
      analysis(2, 'none', []),
    ],
  })
  assert.equal(result.copy.length, 2)
  assert.equal(result.copy[0]?.sourceImageIndex, 0)
  assert.equal(result.copy[0]?.origin, 'original')
  assert.equal(result.copy[1]?.sourceImageIndex, 1)
  assert.equal(result.copy[1]?.sourceLayout, 'single')
  assert.equal(result.copy[1]?.origin, 'split')
  assert.equal(result.copy[1]?.inferredBottom, true)
  assert.ok(result.warnings.some((warning) => warning.includes('第 3 张没有可识别文字，已跳过')))
  assert.ok(result.warnings.some((warning) => warning.includes('第 2 张为单格')))
  assert.ok(result.warnings.some((warning) => warning.includes('自动拆解为双格失败')))
})

test('图片全无文字时按链接标题/正文/标签拆双格；完全没有文字则报错', async () => {
  const source = {
    title: '停止内耗的方法',
    caption: '不要为还没发生的事焦虑。先做好眼前的事情。',
    tags: ['成长'],
  }
  const result = await buildSourceCopyItems({
    source,
    analyses: [analysis(0, 'none', [])],
  })
  assert.ok(result.copy.length >= 1)
  assert.ok(result.copy.every((item) => item.sourceImageIndex === null))
  assert.ok(result.copy.every((item) => item.sourceLayout === 'link-text'))
  assert.ok(result.copy.every((item) => item.origin === 'link-text'))
  assert.ok(result.warnings.some((warning) => warning.includes('第 1 张没有可识别文字，已跳过')))
  assert.ok(result.warnings.some((warning) => warning.includes('已按标题/正文/标签拆为')))

  const disabled = await buildSourceCopyItems({
    source,
    analyses: [analysis(0, 'none', [])],
    allowLinkText: false,
  })
  assert.equal(disabled.copy.length, 0)

  await assert.rejects(
    () => buildSourceCopyItems({ source: null, analyses: [analysis(0, 'none', [])] }),
    /没有可拆解为双格的文字内容/,
  )
})

test('去重、13 组上限与完整保留长文案', async () => {
  const analyses = []
  for (let index = 0; index < 15; index += 1) {
    const top = index === 1 ? '重复上格' : `第${index}组上格`
    analyses.push(
      analysis(index, 'two-panel', [
        { order: 1, role: 'top', text: index === 0 ? '重复上格' : top },
        { order: 2, role: 'bottom', text: `第${index}组下格` },
      ]),
    )
  }
  const result = await buildSourceCopyItems({ source: null, analyses })
  assert.equal(result.copy.length, REDRAW_COPY_MAX)
  assert.equal(
    result.copy.some((item) => item.top === '重复上格' && item.sourceImageIndex === 1),
    false,
  )
  assert.ok(result.warnings.some((warning) => warning.includes(`最多保留 ${REDRAW_COPY_MAX} 组`)))
  assert.ok(result.warnings.some((warning) => warning.includes('已截断')))
  assert.ok(Array.from(clipCopyText('一二三四五六七八九十', 5)).length <= 5)
})

test('replaceSourceCopyItems 重排连续 index 并生成旧到新映射', () => {
  const previous = [
    {
      index: 0,
      top: '旧0',
      bottom: '下0',
      sourceImageIndex: 0,
      sourceLayout: 'single',
      origin: 'split',
      inferredBottom: false,
    },
    {
      index: 1,
      top: '旧1',
      bottom: '下1',
      sourceImageIndex: 0,
      sourceLayout: 'single',
      origin: 'split',
      inferredBottom: false,
    },
    {
      index: 2,
      top: '旧2',
      bottom: '下2',
      sourceImageIndex: 1,
      sourceLayout: 'two-panel',
      origin: 'original',
      inferredBottom: false,
    },
    {
      index: 3,
      top: '旧3',
      bottom: '下3',
      sourceImageIndex: 2,
      sourceLayout: 'two-panel',
      origin: 'original',
      inferredBottom: false,
    },
  ]
  const replacements = [0, 1, 2].map((index) => ({
    index,
    top: `新${index}`,
    bottom: `新下${index}`,
    sourceImageIndex: 0,
    sourceLayout: 'multi',
    origin: 'split',
    inferredBottom: false,
  }))
  const result = replaceSourceCopyItems(previous, 0, replacements)
  assert.deepEqual(result.affectedIndexes, [0, 1])
  assert.deepEqual(result.insertedIndexes, [0, 1, 2])
  assert.equal(result.copy.length, 5)
  assert.deepEqual(
    result.copy.map((item) => item.index),
    [0, 1, 2, 3, 4],
  )
  assert.equal(result.copy[3]?.top, '旧2')
  assert.equal(result.copy[4]?.top, '旧3')
  assert.equal(result.indexMap.get(2), 3)
  assert.equal(result.indexMap.get(3), 4)
  assert.equal(result.indexMap.has(0), false)
  assert.equal(result.indexMap.has(1), false)
})

test('remapCopySlotRecord 与 remapCopyIndexRecord 按新旧索引平移', () => {
  const map = new Map([[2, 3]])
  const slots = remapCopySlotRecord({ 0: '旧0上', 1: '旧0下', 4: '旧2上', 5: '旧2下' }, map)
  assert.deepEqual(slots, { 6: '旧2上', 7: '旧2下' })
  const indexes = remapCopyIndexRecord({ 0: 'a', 2: 'b' }, map)
  assert.deepEqual(indexes, { 3: 'b' })
})

test('OCR 分块与文案归一化：中文/数字/标点之间不插入多余空格', () => {
  const pair = extractTwoPanelPair(
    analysis(0, 'two-panel', [
      { order: 0, role: 'top', text: '1、 鲍师傅，' },
      { order: 1, role: 'top', text: '点芋泥奶贝' },
      { order: 2, role: 'bottom', text: '2025年' },
      { order: 3, role: 'bottom', text: '10个必吃' },
    ]),
  )
  assert.equal(normalizeCopyText(pair?.top ?? ''), '1、鲍师傅，点芋泥奶贝')
  assert.equal(normalizeCopyText(pair?.bottom ?? ''), '2025年10个必吃')
  assert.equal(normalizeCopyText('2025年 ：手机  推荐'), '2025年：手机 推荐')
  assert.equal(normalizeCopyText('GPT Image  2026'), 'GPT Image 2026')
})

test('来源文案清理重复品牌/编号，保留正常编号与句子', () => {
  assert.equal(normalizeCopyText('Holiland 5、好利来，点冰山熔岩'), '5、好利来，点冰山熔岩')
  assert.equal(normalizeCopyText('幸福西饼6、幸福西饼，点榴莲千层'), '6、幸福西饼，点榴莲千层')
  assert.equal(normalizeCopyText('1、鲍师傅，点芋泥奶贝'), '1、鲍师傅，点芋泥奶贝')
})
