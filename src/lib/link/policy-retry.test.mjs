import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../errors.ts'
import { buildLinkImagePrompt } from './image-prompt.ts'
import { formatStructureLock } from './page-structure.ts'
import { generateWithPolicyRetry, isContentPolicyError, parseOptimizedLinkPrompt } from './policy-retry.ts'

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

test('drops the reference image after optimized prompt is still rejected', async () => {
  const calls = []
  const statuses = []
  const optimizedOverrides = []
  const result = await generateWithPolicyRetry({
    hasReference: true,
    optimize: async () => FALLBACK_OVERRIDES,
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
  assert.deepEqual(calls[2].overrides, FALLBACK_OVERRIDES)
  assert.deepEqual(optimizedOverrides, [FALLBACK_OVERRIDES])
  assert.deepEqual(statuses, ['触发图片内容政策限制，AI 优化提示词后重试', '提示词优化后仍被拦截，去掉参考图重试'])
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

test('falls back to dropping the reference image when AI optimization fails', async () => {
  const calls = []
  const statuses = []
  let optimizeCalls = 0
  const result = await generateWithPolicyRetry({
    hasReference: true,
    optimize: async () => {
      optimizeCalls += 1
      throw new Error('未配置文本模型')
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
  assert.equal(calls[1].overrides, undefined)
  assert.equal(calls[1].useReference, false)
  assert.deepEqual(statuses, ['AI 优化提示词失败，去掉参考图重试'])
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
    /AI 优化提示词失败（未配置文本模型）.*仍失败/,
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

test('reuses initial overrides without calling the optimizer again', async () => {
  let optimizeCalls = 0
  await assert.rejects(
    () =>
      generateWithPolicyRetry({
        hasReference: false,
        initialOverrides: FALLBACK_OVERRIDES,
        optimize: async () => {
          optimizeCalls += 1
          return FALLBACK_OVERRIDES
        },
        generate: async () => {
          throw policyError()
        },
      }),
    /AI 优化提示词.*仍失败/,
  )
  assert.equal(optimizeCalls, 0)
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
  const prompt = buildLinkImagePrompt(source, plan, config, 'zh', '原标题主题', ['坏账号'], 'page', true, {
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
  assert.ok(prompt.includes('@作者'))
  assert.ok(prompt.includes('不要出现这些账号或署名：「坏账号」'))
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
  const prompt = buildLinkImagePrompt(source, plan, config, 'zh', '标题', [], 'cover', false)
  assert.match(prompt, /画风：干净的手绘插画/)
  assert.match(prompt, /不要水彩晕染/)
  assert.match(prompt, /画风一致性：/)
})
