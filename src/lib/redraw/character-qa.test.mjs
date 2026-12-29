import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const { buildCharacterQaPrompt, formatCharacterQaFeedback, parseCharacterQaJson } = await import('./character-qa.ts')

test('角色质检解析：缺失锚点或细节问题存在时强制不通过并生成兜底建议', () => {
  const failed = parseCharacterQaJson(
    JSON.stringify({
      passed: true,
      missing: ['后脑小背鳍', '纸尿裤星星印花'],
      detailIssues: ['皮肤被简化成纯蓝色块'],
      richnessIssues: ['背景只有空白纸面'],
      seriesIssues: ['与第 2 张场景重复'],
      suggestion: '',
    }),
  )
  assert.equal(failed.passed, false)
  assert.deepEqual(failed.missing, ['后脑小背鳍', '纸尿裤星星印花'])
  assert.deepEqual(failed.detailIssues, ['皮肤被简化成纯蓝色块'])
  assert.deepEqual(failed.richnessIssues, ['背景只有空白纸面'])
  assert.deepEqual(failed.seriesIssues, ['与第 2 张场景重复'])
  assert.ok(failed.suggestion.includes('后脑小背鳍'))
  assert.ok(failed.suggestion.includes('纯蓝色块'))
  assert.ok(failed.suggestion.includes('背景只有空白纸面'))

  const passed = parseCharacterQaJson(
    JSON.stringify({
      passed: true,
      missing: [],
      detailIssues: [],
      richnessIssues: [],
      seriesIssues: [],
      suggestion: '',
    }),
  )
  assert.equal(passed.passed, true)
  assert.equal(passed.suggestion, '')

  assert.throws(() => parseCharacterQaJson('[]'), /不是 JSON 对象/)
})

test('角色质检提示词包含设定、锚点、丰富度、系列变化与细节要求', () => {
  const prompt = buildCharacterQaPrompt(
    '豚啵啵\n标志物：后脑小背鳍、两瓣尾鳍、纸尿裤印花',
    '{"top":{"scene":"旧木窗边的小书桌","lighting":"左侧暖黄侧光"}}',
    '本张场景：旧木窗边的小书桌',
  )
  assert.ok(prompt.includes('豚啵啵'))
  assert.ok(prompt.includes('后脑小背鳍'))
  assert.ok(prompt.includes('画面丰富度'))
  assert.ok(prompt.includes('纯色块'))
  assert.ok(prompt.includes('上下两格'))
  assert.ok(prompt.includes('"missing"'))
  assert.ok(prompt.includes('"richnessIssues"'))
  assert.ok(prompt.includes('"seriesIssues"'))
  assert.ok(prompt.includes('本张文案与分镜'))
  assert.ok(prompt.includes('旧木窗边的小书桌'))
  assert.ok(prompt.includes('顶部叠字区的标题文字由程序后期叠加'))
})

test('角色质检新维度解析：表达度/人物变化/配角/场景层次与评分', () => {
  const result = parseCharacterQaJson(
    JSON.stringify({
      passed: true,
      missing: [],
      detailIssues: [],
      richnessIssues: [],
      seriesIssues: [],
      expressivenessIssues: ['两格都是默认笑脸，没有情绪变化'],
      characterChangeIssues: ['只戴围裙，没有第二处变化'],
      companionIssues: ['配角只是漂浮微笑，没有互动'],
      sceneDepthIssues: ['缺少前景遮挡'],
      score: 68,
      suggestion: '',
    }),
  )
  assert.equal(result.passed, false)
  assert.equal(result.score, 68)
  assert.deepEqual(result.expressivenessIssues, ['两格都是默认笑脸，没有情绪变化'])
  assert.deepEqual(result.characterChangeIssues, ['只戴围裙，没有第二处变化'])
  assert.deepEqual(result.companionIssues, ['配角只是漂浮微笑，没有互动'])
  assert.deepEqual(result.sceneDepthIssues, ['缺少前景遮挡'])
  const feedback = formatCharacterQaFeedback(result)
  assert.ok(feedback.includes('表达度：两格都是默认笑脸'))
  assert.ok(feedback.includes('人物变化：只戴围裙'))
  assert.ok(feedback.includes('配角表现：配角只是漂浮微笑'))
  assert.ok(feedback.includes('场景层次：缺少前景遮挡'))
  const legacy = parseCharacterQaJson(JSON.stringify({ passed: true, missing: [], detailIssues: [], suggestion: '' }))
  assert.equal(legacy.passed, true)
  assert.deepEqual(legacy.expressivenessIssues, [])
  assert.equal(legacy.score, undefined)
})

test('角色质检提示词包含新检查项、配角权限与补充上下文', () => {
  const prompt = buildCharacterQaPrompt(
    '豚啵啵',
    '{"top":{"emotionBeat":"挑花眼的期待","companion":"小水滴精灵"}}',
    '系列视觉规划：本张配角安排：小水滴精灵',
    { extraContext: '角色备注：允许小生物配角', companionAllowed: true },
  )
  assert.ok(prompt.includes('表达度：'))
  assert.ok(prompt.includes('人物变化：'))
  assert.ok(prompt.includes('配角表现：'))
  assert.ok(prompt.includes('场景层次：'))
  assert.ok(prompt.includes('"expressivenessIssues"'))
  assert.ok(prompt.includes('"companionIssues"'))
  assert.ok(prompt.includes('角色备注：允许小生物配角'))
  const forbidden = buildCharacterQaPrompt('阿团', '', '', { companionAllowed: false })
  assert.ok(forbidden.includes('当前角色卡禁止配角'))
})
