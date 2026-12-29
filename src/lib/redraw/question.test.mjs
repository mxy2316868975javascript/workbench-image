import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  QUESTION_MAX_PAIRS,
  buildQuestionCopyItems,
  buildQuestionPrompt,
  generateQuestionCopy,
  normalizeQuestionPairs,
  parseQuestionDraftJson,
} = await import('./question.ts')

const TOP_MAX = 22
const BOTTOM_MAX = 24

test('解析答案与 pairs 包装、items 和代码块，裁剪超长文案', () => {
  const wrapped = parseQuestionDraftJson(
    JSON.stringify({
      answer: '苏州在古代长期称吴、吴郡、平江等，春秋时期为吴国都城。',
      pairs: [{ top: '苏州古称平江', bottom: '春秋时这里是吴国都城' }],
    }),
  )
  assert.deepEqual(wrapped, {
    answer: '苏州在古代长期称吴、吴郡、平江等，春秋时期为吴国都城。',
    pairs: [{ top: '苏州古称平江', bottom: '春秋时这里是吴国都城' }],
  })

  const longTop = '上'.repeat(40)
  const longBottom = '下'.repeat(40)
  const fenced = parseQuestionDraftJson(
    `\`\`\`json\n{"answer":"正确答案","items":[{"top":"${longTop}","bottom":"${longBottom}"}]}\n\`\`\``,
  )
  assert.equal(fenced.answer, '正确答案')
  assert.equal(Array.from(fenced.pairs[0].top).length, TOP_MAX)
  assert.equal(Array.from(fenced.pairs[0].bottom).length, BOTTOM_MAX)
})

test('过滤缺上格或缺下格的项，按 top 去重，最多保留 30 组', () => {
  const valid = Array.from({ length: 35 }, (_, index) => ({
    top: `候选第${index + 1}句`,
    bottom: `候选第${index + 1}格承接`,
  }))
  const raw = JSON.stringify({
    answer: '这是唯一正确答案',
    pairs: [
      { top: '', bottom: '只有下格' },
      { top: '只有上格', bottom: '   ' },
      { top: '第一句', bottom: '第一格承接' },
      { top: '第一句', bottom: '重复上格' },
      ...valid,
    ],
  })
  const result = parseQuestionDraftJson(raw)
  assert.equal(QUESTION_MAX_PAIRS, 30)
  assert.equal(result.answer, '这是唯一正确答案')
  assert.equal(result.pairs.length, 30)
  assert.equal(result.pairs[0]?.top, '第一句')
  assert.equal(result.pairs[1]?.top, '候选第1句')
  assert.equal(result.pairs[29]?.top, '候选第29句')
})

test('信息不足时允许 pairs 为空数组，答案说明需要补充什么', () => {
  const clarify = parseQuestionDraftJson(JSON.stringify({ answer: '需要补充：你指的是哪个城市的家乡？', pairs: [] }))
  assert.deepEqual(clarify, { answer: '需要补充：你指的是哪个城市的家乡？', pairs: [] })
  const noPairs = parseQuestionDraftJson(JSON.stringify({ answer: '需要补充：请说明角色设定。' }))
  assert.deepEqual(noPairs.pairs, [])
})

test('缺答案或 pairs 全无效时抛校验错误，交给 chatJson 重试', () => {
  assert.throws(() => parseQuestionDraftJson('{"pairs":[{"top":"甲","bottom":"乙"}]}'), /没有返回答案/)
  assert.throws(() => parseQuestionDraftJson('{"answer":"   "}'), /没有返回答案/)
  assert.throws(() => parseQuestionDraftJson('{"answer":"答案","pairs":[{"top":"","bottom":""}]}'), /双格文案不可用/)
  assert.deepEqual(normalizeQuestionPairs(null), [])
})

test('初稿提示词要求先准确回答，清单题分点并映射成 30 组双格候选', () => {
  const prompt = buildQuestionPrompt({ question: '  哪些婚礼不用随礼？ ' })
  assert.ok(prompt.includes('哪些婚礼不用随礼？'))
  assert.ok(prompt.includes(`最多 ${TOP_MAX} 字`))
  assert.ok(prompt.includes(`最多 ${BOTTOM_MAX} 字`))
  assert.ok(prompt.includes('禁止编造数据'))
  assert.ok(prompt.includes('30 组互不重复的双格候选'))
  assert.ok(prompt.includes('清单/建议/观点类问题'))
  assert.ok(prompt.includes('1、2、3'))
  assert.ok(prompt.includes('哪些婚礼不用随礼'))
  assert.ok(prompt.includes('许久不联系的人，突然喊你去参加婚礼随礼'))
  assert.ok(
    prompt.includes('{"answer":"直接、准确的答案；清单题用 1、2、3… 分点","pairs":[{"top":"...","bottom":"..."}]}'),
  )
  assert.ok(prompt.includes('pairs 输出空数组'))
  assert.throws(() => buildQuestionPrompt({ question: '   ' }), /请输入提问或主题/)
})

test('提示词可带角色设定，用于回答「你」指角色的提问', () => {
  const prompt = buildQuestionPrompt({
    question: '你的家乡在古代叫什么名字？',
    character: '豚啵啵\n蓝色小海豚',
  })
  assert.ok(prompt.includes('当前角色设定'))
  assert.ok(prompt.includes('豚啵啵'))
  assert.ok(prompt.includes('设定没写的内容不要编造'))
})

test('传入已确认答案时提示词要求以答案为准，不重新作答', () => {
  const prompt = buildQuestionPrompt({
    question: '我的家乡苏州在古代叫什么名字？',
    answer: '苏州古称吴、吴郡、平江等。',
  })
  assert.ok(prompt.includes('用户已确认的答案'))
  assert.ok(prompt.includes('苏州古称吴、吴郡、平江等。'))
  assert.ok(prompt.includes('answer 原样返回该答案'))
  assert.ok(prompt.includes('不得改写其中的事实'))
  assert.ok(!prompt.includes('pairs 输出空数组'))
})

test('带修改意见时提示词包含当前双格、答案与意见', () => {
  const prompt = buildQuestionPrompt({
    question: '为什么越睡越累？',
    answer: '通常不是睡得少，而是睡眠碎片化和睡前过度思考。',
    current: [{ top: '越睡越累', bottom: '因为睡前想太多' }],
    feedback: '更口语一点',
  })
  assert.ok(prompt.includes('当前已选双格（共 1 组'))
  assert.ok(prompt.includes('上格：越睡越累'))
  assert.ok(prompt.includes('下格：因为睡前想太多'))
  assert.ok(prompt.includes('修改意见'))
  assert.ok(prompt.includes('更口语一点'))
  assert.ok(prompt.includes('保持组数不变'))
  assert.ok(prompt.includes('通常不是睡得少'))
})

test('buildQuestionCopyItems 标记提问来源且不关联来源图', () => {
  const items = buildQuestionCopyItems([
    { top: '第一句', bottom: '第一格承接' },
    { top: '', bottom: '缺上格被丢弃' },
    { top: '第二句', bottom: '第二格承接' },
  ])
  assert.deepEqual(items, [
    {
      index: 0,
      top: '第一句',
      bottom: '第一格承接',
      sourceImageIndex: null,
      sourceLayout: 'text',
      origin: 'question',
      inferredBottom: false,
    },
    {
      index: 1,
      top: '第二句',
      bottom: '第二格承接',
      sourceImageIndex: null,
      sourceLayout: 'text',
      origin: 'question',
      inferredBottom: false,
    },
  ])
})

test('generateQuestionCopy 未配置文本模型或问题为空时报错', async () => {
  await assert.rejects(() => generateQuestionCopy({ question: '为什么越睡越累？' }), /未配置文本模型/)
  await assert.rejects(() => generateQuestionCopy({ question: '   ' }), /请输入提问或主题/)
})
