import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../errors.ts'
import { buildLinkImagePrompt, drawableImageLines } from './image-prompt.ts'
import { formatStructureLock } from './page-structure.ts'
import {
  buildOptimizePromptMessages,
  generateWithPolicyRetry,
  isContentPolicyError,
  parseOptimizedLinkPrompt,
  RETRY_PROMPT_LIMITS,
} from './policy-retry.ts'
import { VINTAGE_SCIENCE_STYLE_NOTE } from './style-presets.ts'

const POLICY_MESSAGE =
  'HTTP 400：非常抱歉，生成的图片可能违反了我们的内容政策。如果你认为此判断有误，请重试或修改提示语。'

function policyError(message = POLICY_MESSAGE) {
  return new AppError({ kind: 'http', status: 400, message })
}

const FALLBACK_OVERRIDES = {
  topic: '安全主题',
  illustration: '柔和画面描述',
  styleNote: '简洁手绘画风',
}

test('recognizes only 400 content policy errors', () => {
  assert.equal(isContentPolicyError(policyError()), true)
  assert.equal(
    isContentPolicyError(
      new AppError({
        kind: 'http',
        status: 400,
        message: 'HTTP 400: Your request was rejected as a result of our safety system.',
      }),
    ),
    true,
  )
  assert.equal(isContentPolicyError(policyError('HTTP 400：images[].image_url is required')), false)
  assert.equal(isContentPolicyError(new AppError({ kind: 'http', status: 502, message: POLICY_MESSAGE })), false)
  assert.equal(isContentPolicyError(new AppError({ kind: 'http', status: 500, message: POLICY_MESSAGE })), false)
  assert.equal(isContentPolicyError(new AppError({ kind: 'validation', status: 400, message: POLICY_MESSAGE })), false)
  assert.equal(isContentPolicyError(new Error(POLICY_MESSAGE)), false)
})

test('parses and cleans optimized prompt fields', () => {
  const parsed = parseOptimizedLinkPrompt(
    '```json\n{"topic":"  #冷知识 #科普 生活冷知识 ","illustration":"柔和手绘画面 #话题","styleNote":""}\n```',
  )
  assert.deepEqual(parsed, {
    topic: '生活冷知识',
    illustration: '柔和手绘画面',
    styleNote: '',
  })
  const long = '画'.repeat(400)
  assert.equal(
    Array.from(parseOptimizedLinkPrompt(JSON.stringify({ ...FALLBACK_OVERRIDES, illustration: long })).illustration)
      .length,
    300,
  )
  assert.throws(() => parseOptimizedLinkPrompt('不是 JSON'), /没有返回可解析的 JSON/)
  assert.throws(
    () => parseOptimizedLinkPrompt(JSON.stringify({ topic: '', illustration: '', styleNote: '' })),
    /优化结果为空/,
  )
  assert.throws(
    () => parseOptimizedLinkPrompt(JSON.stringify({ topic: '主题', illustration: 42, styleNote: '' })),
    /缺少字符串字段/,
  )
})

test('returns the first successful generation without calling the optimizer', async () => {
  let optimizeCalls = 0
  let generateCalls = 0
  const result = await generateWithPolicyRetry({
    hasReference: false,
    optimize: async () => {
      optimizeCalls += 1
      return FALLBACK_OVERRIDES
    },
    generate: async () => {
      generateCalls += 1
      return 'image'
    },
  })
  assert.equal(result, 'image')
  assert.equal(generateCalls, 1)
  assert.equal(optimizeCalls, 0)
})

test('optimizes prompt once and retries with the same reference setting', async () => {
  const calls = []
  const statuses = []
  let optimizeCalls = 0
  const result = await generateWithPolicyRetry({
    hasReference: true,
    optimize: async () => {
      optimizeCalls += 1
      return FALLBACK_OVERRIDES
    },
    onStatus: (message) => statuses.push(message),
    generate: async (overrides, useReference) => {
      calls.push({ overrides, useReference })
      if (calls.length === 1) throw policyError()
      return 'image'
    },
  })
  assert.equal(result, 'image')
  assert.equal(optimizeCalls, 1)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].overrides, undefined)
  assert.equal(calls[0].useReference, true)
  assert.deepEqual(calls[1].overrides, FALLBACK_OVERRIDES)
  assert.equal(calls[1].useReference, true)
  assert.deepEqual(statuses, ['触发图片内容政策限制，AI 优化提示词后重试'])
})

test('drops the reference image only after a second LLM rewrite', async () => {
  const calls = []
  const statuses = []
  const optimizedOverrides = []
  const failures = []
  const result = await generateWithPolicyRetry({
    hasReference: true,
    optimize: async (failure) => {
      failures.push(failure)
      return { ...FALLBACK_OVERRIDES, illustration: `第 ${failures.length} 次改写` }
    },
    onOptimized: (overrides) => optimizedOverrides.push(overrides),
    onStatus: (message) => statuses.push(message),
    generate: async (overrides, useReference) => {
      calls.push({ overrides, useReference })
      if (calls.length <= 2) throw policyError()
      return 'image'
    },
  })
  assert.equal(result, 'image')
  assert.equal(calls.length, 3)
  assert.deepEqual(
    calls.map((call) => call.useReference),
    [true, true, false],
  )
  assert.equal(calls[1].overrides.illustration, '第 1 次改写')
  assert.equal(calls[2].overrides.illustration, '第 2 次改写')
  assert.equal(optimizedOverrides.length, 2)
  assert.equal(failures.length, 2)
  assert.deepEqual(failures[0], { message: POLICY_MESSAGE, attempt: 1, droppedReference: false })
  assert.deepEqual(failures[1], { message: POLICY_MESSAGE, attempt: 2, droppedReference: true })
  assert.deepEqual(statuses, [
    '触发图片内容政策限制，AI 优化提示词后重试',
    '提示词优化后被拦截，AI 再次改写并去掉参考图重试',
  ])
})

test('throws a clear error after limited retries without a reference image', async () => {
  let optimizeCalls = 0
  const calls = []
  await assert.rejects(
    () =>
      generateWithPolicyRetry({
        hasReference: false,
        optimize: async () => {
          optimizeCalls += 1
          return FALLBACK_OVERRIDES
        },
        generate: async (overrides, useReference) => {
          calls.push({ overrides, useReference })
          throw policyError()
        },
      }),
    (error) => {
      assert.equal(error.status, 400)
      assert.match(error.message, /AI 优化提示词/)
      assert.match(error.message, /仍失败/)
      assert.match(error.message, /内容政策/)
      return true
    },
  )
  assert.equal(optimizeCalls, 1)
  assert.equal(calls.length, 2)
})

test('stops retrying when LLM rewrite fails instead of dropping the reference image', async () => {
  const calls = []
  let optimizeCalls = 0
  await assert.rejects(
    () =>
      generateWithPolicyRetry({
        hasReference: true,
        optimize: async () => {
          optimizeCalls += 1
          throw new Error('未配置文本模型')
        },
        generate: async (overrides, useReference) => {
          calls.push({ overrides, useReference })
          throw policyError()
        },
      }),
    /AI 优化提示词失败（未配置文本模型），已停止重试/,
  )
  assert.equal(optimizeCalls, 1)
  assert.equal(calls.length, 1)
})

test('reports optimizer failure when no reference fallback is available', async () => {
  await assert.rejects(
    () =>
      generateWithPolicyRetry({
        hasReference: false,
        optimize: async () => {
          throw new Error('未配置文本模型')
        },
        generate: async () => {
          throw policyError()
        },
      }),
    /AI 优化提示词失败（未配置文本模型），已停止重试/,
  )
})

test('propagates abort and non-policy errors without retrying', async () => {
  let optimizeCalls = 0
  await assert.rejects(
    () =>
      generateWithPolicyRetry({
        hasReference: true,
        optimize: async () => {
          optimizeCalls += 1
          throw new AppError({ kind: 'aborted', message: '请求已取消' })
        },
        generate: async () => {
          throw policyError()
        },
      }),
    (error) => error.kind === 'aborted',
  )
  assert.equal(optimizeCalls, 1)

  const validation400 = new AppError({ kind: 'http', status: 400, message: 'HTTP 400：images[].image_url is required' })
  let generateCalls = 0
  await assert.rejects(
    () =>
      generateWithPolicyRetry({
        hasReference: true,
        optimize: async () => FALLBACK_OVERRIDES,
        generate: async () => {
          generateCalls += 1
          throw validation400
        },
      }),
    (error) => error === validation400,
  )
  assert.equal(generateCalls, 1)
})

test('initial overrides are a baseline and policy retry still calls the optimizer', async () => {
  let optimizeCalls = 0
  const calls = []
  const baseline = { ...FALLBACK_OVERRIDES, illustration: '外层校验已改写' }
  const rewritten = { ...FALLBACK_OVERRIDES, illustration: '政策失败再改写' }
  await assert.rejects(
    () =>
      generateWithPolicyRetry({
        hasReference: false,
        initialOverrides: baseline,
        optimize: async () => {
          optimizeCalls += 1
          return rewritten
        },
        generate: async (overrides) => {
          calls.push(overrides)
          throw policyError()
        },
      }),
    /AI 优化提示词.*仍失败/,
  )
  assert.equal(optimizeCalls, 1)
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0], baseline)
  assert.deepEqual(calls[1], rewritten)
})

test('retry mode prompt includes failure details and cleans forbidden terms from output', () => {
  const messages = buildOptimizePromptMessages({
    planRole: 'page',
    sourceTitle: '原标题',
    topic: '原主题',
    illustration: '原画面',
    styleNote: '原画风',
    textLines: ['图上文字'],
    purpose: 'retry',
    failure: {
      message: '缺少角色与道具',
      missing: ['图上文字缺失'],
      mismatched: ['错字'],
      extra: ['水印'],
      signature: ['某署名'],
    },
    forbiddenTerms: ['某标题'],
    previousPrompt: '旧提示词包含某标题',
  })
  assert.match(messages.system, /重试改写助手/)
  assert.ok(messages.user.includes('缺少角色与道具'))
  assert.ok(messages.user.includes('图上文字缺失'))
  assert.ok(messages.user.includes('错字'))
  assert.ok(messages.user.includes('水印'))
  assert.ok(messages.user.includes('某署名'))
  assert.ok(messages.user.includes('旧提示词'))
  assert.ok(!messages.user.includes('某标题'))
  assert.ok(messages.maxTokens > 1_200)
})

test('retry limits and forbiddenTerms clean optimized fields', () => {
  const long = '画'.repeat(700)
  const parsed = parseOptimizedLinkPrompt(
    JSON.stringify({
      topic: '标题词 主题',
      illustration: `${long} 标题词 #话题`,
      styleNote: '画风 标题词',
    }),
    { limits: RETRY_PROMPT_LIMITS, forbiddenTerms: ['标题词'] },
  )
  assert.equal(parsed.topic, '主题')
  assert.equal(Array.from(parsed.illustration).length, 600)
  assert.ok(!parsed.illustration.includes('标题词'))
  assert.equal(parsed.styleNote, '画风')
})

test('parses panel illustrations and keeps optional shape for legacy prompts', () => {
  const parsed = parseOptimizedLinkPrompt(
    JSON.stringify({
      topic: '安全主题',
      illustration: '安全画面',
      styleNote: '安全画风',
      panelIllustrations: ['上格画面', '下格画面'],
    }),
  )
  assert.deepEqual(parsed.panelIllustrations, ['上格画面', '下格画面'])
  assert.equal('panelIllustrations' in parseOptimizedLinkPrompt(JSON.stringify(FALLBACK_OVERRIDES)), false)
  assert.throws(
    () => parseOptimizedLinkPrompt(JSON.stringify({ ...FALLBACK_OVERRIDES, panelIllustrations: ['上格画面', ''] })),
    /存在空的分格画面描述/,
  )
})

test('card prompt keeps per-panel lines and applies per-panel overrides', () => {
  const source = {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
    contentId: '1',
    title: '标题',
    author: '作者',
    authorId: '',
    publishedAt: '',
    stats: { likes: null, collects: null, comments: null, shares: null },
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
  const structure = {
    layout: '上下双格',
    panelCount: 2,
    panels: [
      {
        position: '上格',
        content: '原上格画面',
        textLineIndexes: [0],
        source: { imageIndexes: [0], segmentIds: [], factId: 'fact-1' },
      },
      {
        position: '下格',
        content: '原下格画面',
        textLineIndexes: [1],
        source: { imageIndexes: [1], segmentIds: [], factId: 'fact-2' },
      },
    ],
    textPlacement: '先上后下',
  }
  const plan = {
    index: 1,
    role: 'page',
    sourceIndex: 0,
    sourceUrl: '',
    illustration: '卡片画面',
    textLines: ['上格事实', '下格事实'],
    structure,
    imageId: null,
    status: 'idle',
  }
  const config = {
    styleNote: '',
    useReference: true,
    coverUseReference: true,
    size: '1080x1440',
    signature: '@作者',
  }
  const prompt = buildLinkImagePrompt(
    source,
    plan,
    config,
    '主题',
    [],
    'page',
    true,
    {
      panelIllustrations: ['安全上格', '安全下格'],
    },
    2,
  )
  assert.ok(prompt.includes('内容卡片固定上下双格'))
  assert.ok(prompt.includes('上格（第 1 格）画面：安全上格'))
  assert.ok(prompt.includes('下格（第 2 格）画面：安全下格'))
  assert.ok(!prompt.includes('原上格画面'))
  assert.ok(prompt.includes('「上格事实」'))
  assert.ok(prompt.includes('「下格事实」'))
  assert.ok(prompt.includes('第 1 张参考图对应上格来源，第 2 张参考图对应下格来源'))
})

test('prompt overrides only replace topic, illustration and style note', () => {
  const structure = {
    layout: '左右两格',
    panelCount: 2,
    panels: [
      { position: '左格', content: '左侧主体', textLineIndexes: [0] },
      { position: '右格', content: '右侧主体', textLineIndexes: [1] },
    ],
    textPlacement: '先左后右',
  }
  const source = {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
    contentId: '1',
    title: '原标题',
    author: '作者',
    authorId: '',
    publishedAt: '',
    stats: { likes: null, collects: null, comments: null, shares: null },
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
  const plan = {
    index: 1,
    role: 'page',
    sourceIndex: 0,
    sourceUrl: '',
    illustration: '原画面描述',
    textLines: ['保留标题', '第二行'],
    structure,
    imageId: null,
    status: 'idle',
  }
  const config = {
    styleNote: '原画风说明',
    useReference: false,
    coverUseReference: true,
    size: '1080x1440',
    signature: '@作者',
  }
  const prompt = buildLinkImagePrompt(source, plan, config, '原标题主题', ['坏账号'], 'page', true, {
    topic: '安全主题',
    illustration: '柔和画面',
    styleNote: '安全画风',
  })
  assert.match(prompt, /主题：安全主题。/)
  assert.match(prompt, /画风：安全画风。/)
  assert.match(prompt, /画面：柔和画面。/)
  assert.ok(!prompt.includes('原标题主题'))
  assert.ok(!prompt.includes('原画面描述'))
  assert.ok(!prompt.includes('原画风说明'))
  assert.ok(prompt.includes('「保留标题」\n「第二行」'))
  assert.ok(prompt.includes(formatStructureLock(structure)))
  assert.ok(prompt.includes('不要出现这些账号或署名：「坏账号」、「@作者」'))
  assert.ok(prompt.includes('不要自行绘制任何署名'))
  assert.ok(!prompt.includes('右下角固定绘制'))
  assert.ok(prompt.includes('1152x1536'))
  assert.ok(prompt.includes('不裁切内容'))
  assert.ok(prompt.includes('1080x1440'))
  assert.ok(prompt.includes('画风一致性：'))
})

test('default prompt uses explicit style note and style consistency rule', () => {
  const source = {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
    contentId: '1',
    title: '标题',
    author: '作者',
    authorId: '',
    publishedAt: '',
    stats: { likes: null, collects: null, comments: null, shares: null },
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
  const plan = {
    index: 0,
    role: 'cover',
    sourceIndex: null,
    sourceUrl: '',
    illustration: '封面画面',
    textLines: ['标题'],
    imageId: null,
    status: 'idle',
  }
  const config = {
    styleNote: '',
    useReference: false,
    coverUseReference: true,
    size: '1080x1440',
    signature: '',
  }
  const prompt = buildLinkImagePrompt(source, plan, config, '标题', [], 'cover', false)
  assert.match(prompt, /画风：默认封面风格要求/)
  assert.match(prompt, /参考图风格：暖米白纸底/)
  assert.match(prompt, /禁止水彩晕染/)
  assert.match(prompt, /画风一致性：/)
  assert.ok(prompt.includes('封面底部不预留落款带或额外空白'))
  assert.ok(!prompt.includes('底部预留约 5% 落款带'))
  const customPrompt = buildLinkImagePrompt(
    source,
    plan,
    { ...config, styleNote: '复古水彩绘本风格' },
    '标题',
    [],
    'cover',
    false,
  )
  assert.ok(customPrompt.includes('用户画风补充'))
  assert.ok(customPrompt.includes('复古水彩绘本风格'))
})

test('quote-card prompts render single-page and two-panel templates with shared footer', () => {
  const source = {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
    contentId: '1',
    title: '标题',
    author: '作者',
    authorId: '',
    publishedAt: '',
    stats: { likes: null, collects: null, comments: null, shares: null },
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
  const config = {
    styleNote: '',
    useReference: false,
    coverUseReference: true,
    size: '1080x1440',
    signature: '@嗨 momo',
  }
  const singlePlan = {
    index: 1,
    role: 'page',
    sourceIndex: 0,
    sourceUrl: '',
    illustration: '山野场景',
    textLines: ['自给自足的光', '永远都不会暗'],
    structure: {
      layout: '金句整页',
      panelCount: 1,
      panels: [{ position: '整页', content: '山野场景', textLineIndexes: [0, 1] }],
      textPlacement: '整页顶部大标题区，下方完整插画区',
    },
    imageId: null,
    status: 'idle',
  }
  const singlePrompt = buildLinkImagePrompt(source, singlePlan, config, '主题', [], 'page', true, undefined, 2)
  assert.ok(singlePrompt.includes('整页单格'))
  assert.ok(singlePrompt.includes('「自给自足的光」\n「永远都不会暗」'))
  assert.ok(!singlePrompt.includes('固定上下双格'))
  assert.ok(!singlePrompt.includes('上下双格金句卡'))
  assert.ok(singlePrompt.includes('实际生成画布为竖版 3:4（1152x1536）'))
  assert.ok(singlePrompt.includes('左右不要留空白边'))
  assert.ok(singlePrompt.includes('不会裁切标题文字'))
  assert.ok(singlePrompt.includes('并在底部叠加落款带'))
  assert.ok(singlePrompt.includes('距离各自面板底边至少留出约 12% 高度的空白'))
  assert.ok(singlePrompt.includes('不要自行绘制外框、圆角边框'))
  assert.ok(singlePrompt.includes('统一暖米白纸底（轻微暖调、极淡纸纹）'))
  assert.ok(singlePrompt.includes('标题区与插画区使用同一种纸底颜色'))
  assert.ok(!singlePrompt.includes('纯白或极浅暖白干净背景'))
  assert.ok(!singlePrompt.includes('全幅浅米黄旧纸底'))
  assert.ok(singlePrompt.includes('清晰端庄的毛笔楷书/行楷题字风格'))
  assert.ok(singlePrompt.includes('避免夸张飞白、枯笔、断笔、草书连笔、粘连和重影'))
  assert.ok(singlePrompt.includes('标题字号以成图宽度约 4%-5.5% 为上限'))
  assert.ok(singlePrompt.includes('单行不超过约 5.5%、两行不超过约 4.5%、三行不超过约 3.5%'))
  assert.ok(singlePrompt.includes('标题字号不得低于成图宽度的约 3.5%'))
  assert.ok(!singlePrompt.includes('5%-6.5%'))
  assert.ok(!singlePrompt.includes('6%-7.5%'))
  assert.ok(!singlePrompt.includes('单行不超过约 7.5%'))
  assert.ok(!singlePrompt.includes('毛笔行书'))
  assert.ok(singlePrompt.includes('完整画出每格画面描述中的全部关键主体、动作和道具'))
  assert.ok(singlePrompt.includes('不要拆开数字、量词和后面的名词'))
  assert.ok(singlePrompt.includes('颜色限制只针对标题文字，插画中的物体颜色不受限制'))
  assert.ok(singlePrompt.includes('画风描述只限制线条、配色、材质与笔触，不得据此减少画面主体'))
  assert.ok(singlePrompt.includes('完整叙事构图，人物与关键道具齐全'))
  assert.ok(singlePrompt.includes('所有标题文字统一使用同一种墨黑色'))
  assert.ok(singlePrompt.includes('不做关键词变色强调'))
  assert.ok(!singlePrompt.includes('关键词可用暗红色'))
  assert.ok(!singlePrompt.includes('#7a1f24'))
  assert.ok(!singlePrompt.includes('深蓝'))
  assert.ok(singlePrompt.includes('最高优先级：标题文字必须完整清晰'))
  assert.ok(singlePrompt.includes('标题区只允许暖米白纸底（仅极淡纸纹，与插画区同色）和标题文字'))
  assert.ok(singlePrompt.includes('第一行标题顶端必须距整张画布顶部至少 12% 高度'))
  assert.ok(singlePrompt.includes('绝不能从画布顶部或 4%-6% 位置开始'))
  assert.ok(singlePrompt.includes('标题文字、始终位于画面最上层') || singlePrompt.includes('始终位于画面最上层'))
  assert.ok(!singlePrompt.includes('标题不要压住人物脸部'))
  assert.ok(!singlePrompt.includes('第 1 张参考图对应上格来源'))
  assert.ok(singlePrompt.includes('按金句卡模板重新设计'))

  const doublePlan = {
    ...singlePlan,
    textLines: ['情绪很贵', '要接触让你愉快的人'],
    structure: {
      layout: '金句上下双格',
      panelCount: 2,
      panels: [
        { position: '上格', content: '上格独处场景', textLineIndexes: [0] },
        { position: '下格', content: '下格朋友相聚', textLineIndexes: [1] },
      ],
      textPlacement: '先上后下',
    },
  }
  const doublePrompt = buildLinkImagePrompt(source, doublePlan, config, '主题', [], 'page', true, undefined, 2)
  assert.ok(doublePrompt.includes('上下双格金句卡'))
  assert.ok(doublePrompt.includes('上格（第 1 格）画面：上格独处场景'))
  assert.ok(doublePrompt.includes('下格（第 2 格）画面：下格朋友相聚'))
  assert.ok(doublePrompt.includes('下格必画场景元素（必须全部出现在该格插画区，缺一不可'))
  assert.ok(doublePrompt.includes('（1）下格朋友相聚'))
  assert.ok(doublePrompt.includes('下格插画必须完整呈现：下格朋友相聚'))
  assert.ok(doublePrompt.includes('插画复核：绘制前逐格核对必画场景元素清单'))
  assert.ok(doublePrompt.includes('上下等分'))
  assert.ok(doublePrompt.includes('分界线'))
  assert.ok(doublePrompt.includes('标题块宽度不超过面板宽度的 85%'))
  assert.ok(doublePrompt.includes('画面中不要出现列表编号'))
  assert.ok(doublePrompt.includes('人物头部、头发、手、服饰、道具和装饰不得进入标题区或遮挡标题文字'))
  assert.ok(doublePrompt.includes('负面约束补充：标题文字不得被人物'))
  assert.ok(doublePrompt.includes('所有标题文字统一使用同一种墨黑色'))
  assert.ok(doublePrompt.includes('不出现红色、暗红、酒红、赭红、棕色、蓝色或任何彩色高亮'))
  assert.ok(doublePrompt.includes('下格第一行标题顶端距整张画布顶部至少 54% 高度'))
  assert.ok(doublePrompt.includes('参考图说明：第 1 张参考图对应上格来源，第 2 张参考图对应下格来源'))

  const propPrompt = buildLinkImagePrompt(
    source,
    {
      ...singlePlan,
      illustration: '下格：餐桌上一杯盐水、红辣椒和勺子，人物手拿水杯准备喝',
      textLines: ['用盐水解辣'],
      structure: {
        ...singlePlan.structure,
        panels: [
          {
            position: '下格',
            content: '下格：餐桌上一杯盐水、红辣椒和勺子，人物手拿水杯准备喝',
            textLineIndexes: [0],
          },
        ],
      },
    },
    config,
    '主题',
    [],
    'page',
    false,
    undefined,
    3,
  )
  assert.ok(propPrompt.includes('画面：餐桌上一杯盐水、红辣椒和勺子，人物手拿水杯准备喝'))
  assert.ok(
    propPrompt.includes(
      '必画场景元素（必须全部出现在该格插画区，缺一不可，禁止只画人物特写或省略关键道具）：（1）餐桌上一杯盐水（2）红辣椒（3）勺子（4）人物手拿水杯准备喝。',
    ),
  )
  assert.ok(propPrompt.includes('每格画面最终核对（最高优先级）：下格插画区必须实际出现'))
  assert.ok(propPrompt.includes('距离各自面板底边至少留出约 12% 高度的空白'))
  assert.ok(propPrompt.includes('位于插画区中部偏上'))
  assert.ok(propPrompt.includes('桌面、容器和关键道具必须完整露出，不能贴底边或被裁切'))

  const coverPlan = {
    index: 0,
    role: 'cover',
    sourceIndex: null,
    sourceUrl: '',
    illustration: '封面主视觉',
    textLines: ['主标题'],
    structure: {
      layout: '封面金句双格',
      panelCount: 2,
      panels: [
        { position: '上格', content: '标题与小场景', textLineIndexes: [0] },
        { position: '下格', content: '封面主视觉', textLineIndexes: [] },
      ],
      textPlacement: '上格标题+小场景，下格主视觉',
    },
    imageId: null,
    status: 'idle',
  }
  const coverPrompt = buildLinkImagePrompt(source, coverPlan, config, '主标题', [], 'cover', false, undefined, 0)
  assert.ok(coverPrompt.includes('封面上下双格'))
  assert.ok(coverPrompt.includes('「主标题」'))
  assert.ok(!coverPrompt.includes('副标题'))
  assert.ok(!coverPrompt.includes('第 2 行副标题'))
  assert.ok(coverPrompt.includes('下格主视觉：封面主视觉'))
  assert.ok(coverPrompt.includes('最高优先级：标题文字必须完整清晰'))
  assert.ok(coverPrompt.includes('第一行标题顶端必须距整张画布顶部至少 12% 高度'))
  assert.ok(coverPrompt.includes('封面上下双格：上格第一行标题顶端距整张画布顶部至少 12% 高度'))
  assert.ok(coverPrompt.includes('主标题以浓墨黑为主，关键词或数字可用朱红/暖红强调'))
  assert.ok(coverPrompt.includes('厚重醒目的毛笔书法/行楷题字风格'))
  assert.ok(!coverPrompt.includes('副标题居中黑色粗体'))
  assert.ok(!coverPrompt.includes('所有标题文字统一使用同一种墨黑色'))
  assert.ok(coverPrompt.includes('画面中不要出现列表编号'))
  assert.ok(!coverPrompt.includes('关键词可用暗红色'))
  assert.ok(!coverPrompt.includes('墨黑色为主、关键词暗红色'))
  assert.ok(coverPrompt.includes('标题区只允许暖米白纸底（仅极淡纸纹，与插画区同色）和标题文字'))
  assert.ok(coverPrompt.includes('统一暖米白纸底（轻微暖调、极淡纸纹）'))
  assert.ok(coverPrompt.includes('标题区与插画区使用同一种纸底颜色'))
  assert.ok(!coverPrompt.includes('纯白或极浅暖白干净背景'))
  assert.ok(!coverPrompt.includes('全幅浅米黄旧纸底'))
  assert.ok(coverPrompt.includes('标题字号以画布宽度约 4%-5.5% 为上限'))
  assert.ok(coverPrompt.includes('标题字号不得低于画布宽度的约 3.5%'))
  assert.ok(!coverPrompt.includes('5%-6.5%'))
  assert.ok(coverPrompt.includes('封面不显示落款或署名'))
  assert.ok(coverPrompt.includes('元素丰富度：每格画面至少包含'))
  assert.ok(coverPrompt.includes('封面主视觉：保留并重组原封面主题的 3-6 个核心主体'))
  assert.ok(coverPrompt.includes('封面主视觉必画场景元素'))
  assert.ok(coverPrompt.includes('封面不预留底部落款带或额外底部空白'))
  assert.ok(!coverPrompt.includes('距离各自面板底边至少留出约 12% 高度的空白'))
})

test('cover prompt never leaks the platform title when selected title is empty', () => {
  const source = {
    platform: 'douyin',
    url: 'https://v.douyin.com/demo/',
    resolvedUrl: 'https://www.douyin.com/video/demo',
    contentId: 'demo',
    title: '第4集 | 500个生活冷知识第四集。',
    author: '图解万物',
    authorId: '',
    publishedAt: '',
    stats: { likes: 0, collects: 0, comments: 0, shares: 0 },
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
  const config = {
    styleNote: '',
    useReference: false,
    coverUseReference: false,
    size: '1080x1440',
    signature: '',
  }
  const plan = {
    index: 0,
    role: 'cover',
    sourceIndex: 0,
    sourceUrl: '',
    illustration: '封面主视觉',
    textLines: ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV'],
    structure: {
      layout: '封面金句整页',
      panelCount: 1,
      panels: [{ position: '整页', content: '封面主视觉', textLineIndexes: [0, 1] }],
      textPlacement: '整页顶部大标题区，下方主视觉插画',
    },
    imageId: null,
    status: 'idle',
  }
  const prompt = buildLinkImagePrompt(source, plan, config, undefined, [], 'cover', false, undefined, 0)
  assert.ok(!prompt.includes('第4集 | 500个生活冷知识第四集。'))
  assert.ok(prompt.includes('主题：500个生活冷知识(第四集)'))
  assert.ok(prompt.includes('禁止绘制平台原标题、主题元数据、参考图原文字、集数前缀或任何未列出的第一行标题'))
})

test('vintage science style uses warm paper and colored-pencil elements without changing structure', () => {
  const source = {
    platform: 'douyin',
    url: 'https://v.douyin.com/demo/',
    resolvedUrl: 'https://www.douyin.com/video/demo',
    contentId: 'demo',
    title: '第4集 | 500个生活冷知识第四集。',
    author: '图解万物',
    authorId: '',
    publishedAt: '',
    stats: { likes: 0, collects: 0, comments: 0, shares: 0 },
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
  const config = {
    styleNote: VINTAGE_SCIENCE_STYLE_NOTE,
    useReference: false,
    coverUseReference: false,
    size: '1080x1440',
    signature: '',
  }
  const pagePlan = {
    index: 1,
    role: 'page',
    sourceIndex: 0,
    sourceUrl: '',
    illustration: '餐桌、盐水、红辣椒、勺子与准备喝水的人物',
    textLines: ['用盐水解辣'],
    structure: {
      layout: '金句整页',
      panelCount: 1,
      panels: [{ position: '整页', content: '餐桌、盐水、红辣椒、勺子与准备喝水的人物', textLineIndexes: [0] }],
      textPlacement: '整页顶部大标题区，下方完整插画区',
    },
    imageId: null,
    status: 'idle',
  }
  const pagePrompt = buildLinkImagePrompt(source, pagePlan, config, undefined, [], 'page', false, undefined, 0)
  assert.ok(pagePrompt.includes('统一暖米白纸底（轻微暖调、极淡纸纹）'))
  assert.ok(pagePrompt.includes('标题区与插画区使用同一种纸底颜色'))
  assert.ok(!pagePrompt.includes('全幅浅米黄旧纸底'))
  assert.ok(pagePrompt.includes('手绘线稿 + 彩铅/淡彩平涂的复古科普插画区'))
  assert.ok(pagePrompt.includes('复古科普元素规则'))
  assert.ok(pagePrompt.includes('清晰深色手绘墨线/钢笔线稿'))
  assert.ok(pagePrompt.includes('2-4 个与主题一致的无文字小道具'))
  assert.ok(pagePrompt.includes('复古风格只改变线条、上色和元素风格，不改版式结构与纸底'))
  assert.ok(pagePrompt.includes('版式结构锁（必须严格保持不变）'))
  assert.ok(pagePrompt.includes('清晰端庄的毛笔楷书/行楷题字风格'))
  assert.ok(pagePrompt.includes('并在底部叠加落款带'))
  assert.ok(!pagePrompt.includes('纯白或极浅暖白干净背景'))
  assert.ok(!pagePrompt.includes('水彩/手绘插画区'))

  const coverPlan = {
    ...pagePlan,
    index: 0,
    role: 'cover',
    textLines: ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV'],
    structure: {
      layout: '封面金句整页',
      panelCount: 1,
      panels: [{ position: '整页', content: '封面主视觉', textLineIndexes: [0, 1] }],
      textPlacement: '整页顶部大标题区，下方主视觉插画',
    },
  }
  const coverPrompt = buildLinkImagePrompt(source, coverPlan, config, undefined, [], 'cover', false, undefined, 0)
  assert.ok(coverPrompt.includes('统一暖米白纸底（轻微暖调、极淡纸纹）'))
  assert.ok(coverPrompt.includes('标题区与插画区使用同一种纸底颜色'))
  assert.ok(!coverPrompt.includes('全幅浅米黄旧纸底'))
  assert.ok(coverPrompt.includes('手绘线稿 + 彩铅/淡彩平涂的复古科普插画区'))
  assert.ok(coverPrompt.includes('复古风格只改变线条、上色和元素风格，不改版式结构与纸底'))
  assert.ok(coverPrompt.includes('封面不预留底部落款带或额外底部空白'))
  assert.ok(coverPrompt.includes('封面不显示落款或署名'))
  assert.ok(!coverPrompt.includes('第4集 | 500个生活冷知识第四集。'))
  assert.ok(coverPrompt.includes('禁止绘制平台原标题'))
  assert.ok(!coverPrompt.includes('纯白或极浅暖白干净背景'))
})

test('cover prompt keeps an episode-prefixed original title while content lines still filter noise', () => {
  const lines = ['第4集 | 500个生活冷知识第四集。', '500 Life Trivia · Volume IV']
  assert.deepEqual(drawableImageLines(lines, { preserveFirst: true }), lines)
  assert.deepEqual(drawableImageLines(lines, { preserveFirst: false }), ['500 Life Trivia · Volume IV'])
})

test('fallback cover prompt draws only the main title and never subtitle/extra lines', () => {
  const source = {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
    contentId: '1',
    title: '原标题',
    author: '作者',
    authorId: '',
    publishedAt: '',
    stats: { likes: null, collects: null, comments: null, shares: null },
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
  const config = {
    styleNote: '',
    useReference: false,
    coverUseReference: true,
    size: '1080x1440',
    signature: '@测试',
  }
  const plan = {
    index: 0,
    role: 'cover',
    sourceIndex: null,
    sourceUrl: '',
    illustration: '封面主视觉',
    textLines: ['主标题', '旧副标题', '第一期'],
    structure: { layout: '封面自由构图（不锁定原图分格）', panelCount: 1, panels: [], textPlacement: '' },
    imageId: null,
    status: 'idle',
  }
  const prompt = buildLinkImagePrompt(source, plan, config, '主标题', [], 'cover', false, undefined, 0)
  assert.ok(prompt.includes('「主标题」'))
  assert.ok(!prompt.includes('旧副标题'))
  assert.ok(!prompt.includes('第一期'))
  assert.ok(!prompt.includes('副标题'))
  assert.ok(prompt.includes('只绘制上面列出的主标题'))
})
