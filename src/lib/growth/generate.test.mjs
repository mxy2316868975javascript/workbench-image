import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGrowthImagePrompt,
  buildGrowthLogoPrompt,
  parseAccountPlan,
  parseMaintenancePlan,
  parseMonetizationPlan,
  parseNicheBrief,
  parsePosts,
  parseReferenceAnalysis,
  parseResearchSummary,
} from './parse.ts'

test('parseNicheBrief 校验必填字段和数组', () => {
  const brief = parseNicheBrief(
    JSON.stringify({
      niche: ' AI 生产力工具 ',
      audience: '独立开发者',
      pillars: ['工具测评', '工作流'],
      keywords: ['ai tools'],
      positioning: '少加班',
    }),
  )
  assert.equal(brief.niche, 'AI 生产力工具')
  assert.deepEqual(brief.pillars, ['工具测评', '工作流'])
  assert.throws(() => parseNicheBrief(JSON.stringify({ niche: 'x' })), /缺少/)
})

test('parseAccountPlan 清理 @ 和非法字符', () => {
  const plan = parseAccountPlan(
    JSON.stringify({
      displayName: 'AI 省时站',
      username: '@ai_saver!',
      bio: '用 AI 少加班',
      logoPrompt: 'minimal logo',
    }),
  )
  assert.equal(plan.username, 'ai_saver')
})

test('parseReferenceAnalysis 要求结构和爆款原因', () => {
  const analysis = parseReferenceAnalysis(
    JSON.stringify({
      hook: '钩子',
      painPoint: '痛点',
      structure: ['开头', '主体'],
      cta: '关注',
      whyViral: ['具体原因'],
    }),
  )
  assert.deepEqual(analysis.structure, ['开头', '主体'])
  assert.throws(() => parseReferenceAnalysis(JSON.stringify({ hook: 'h', painPoint: 'p', cta: 'c' })), /缺少内容结构/)
})

test('parseResearchSummary 兼容数组和对象两种输出', () => {
  assert.deepEqual(parseResearchSummary(JSON.stringify(['共性一', '共性二'])), ['共性一', '共性二'])
  assert.deepEqual(parseResearchSummary(JSON.stringify({ summary: ['共性三'] })), ['共性三'])
  assert.throws(() => parseResearchSummary(JSON.stringify({ summary: [] })), /缺少共性/)
})

test('parsePosts 过滤无效 referenceId 并清理标签', () => {
  const posts = parsePosts(
    JSON.stringify({
      posts: [
        {
          referenceId: 'ref-1',
          hook: 'hook',
          caption: 'caption',
          tags: ['#ai tools', 'productivity', 'ai'],
          cta: 'follow',
          imageTitle: 'Ship faster',
          imageSubtitle: 'A three-step checklist',
          imagePoints: ['Define scope', 'Review risks', 'Ship weekly'],
          imagePrompt: 'clean desk',
        },
        {
          referenceId: 'missing',
          hook: 'hook2',
          caption: 'caption2',
          tags: ['ai'],
          cta: 'cta',
          imageTitle: 'Title two',
          imageSubtitle: 'Subtitle two',
          imagePoints: ['One', 'Two', 'Three', 'Four', 'Five', 'Six'],
          imagePrompt: 'prompt',
        },
      ],
    }),
    ['ref-1'],
  )
  assert.equal(posts.length, 2)
  assert.equal(posts[0].referenceId, 'ref-1')
  assert.equal(posts[1].referenceId, null)
  assert.deepEqual(posts[0].tags, ['aitools', 'productivity', 'ai'])
  assert.throws(
    () =>
      parsePosts(
        JSON.stringify({
          posts: [
            {
              hook: 'h',
              caption: 'c',
              cta: 'cta',
              imageTitle: 't',
              imageSubtitle: 's',
              imagePoints: ['a', 'b', 'c'],
              imagePrompt: 'p',
              tags: [],
            },
          ],
        }),
        [],
      ),
    /缺少帖子标签/,
  )
  assert.throws(
    () =>
      parsePosts(
        JSON.stringify({
          posts: [
            {
              hook: 'h',
              caption: 'c',
              cta: 'cta',
              imageTitle: 't',
              imageSubtitle: 's',
              imagePoints: ['a', 'b'],
              imagePrompt: 'p',
              tags: ['ai'],
            },
          ],
        }),
        [],
      ),
    /缺少图上要点/,
  )
})

test('parseMaintenancePlan 与 parseMonetizationPlan 校验完整性', () => {
  const maintenance = parseMaintenancePlan(
    JSON.stringify({
      replies: [{ scenario: '求链接', reply: '看简介' }],
      checklist: ['每天回复评论'],
    }),
  )
  assert.equal(maintenance.replies.length, 1)

  const monetization = parseMonetizationPlan(
    JSON.stringify({
      options: [
        { kind: 'digital', title: '模板', firstStep: '做模板', notes: '' },
        { kind: 'affiliate', title: '联盟', firstStep: '申请', notes: '' },
        { kind: 'brand', title: '喊话', firstStep: '案例', notes: '' },
      ],
    }),
  )
  assert.equal(monetization.options.length, 3)
  assert.equal(monetization.selectedKind, null)
  assert.throws(
    () => parseMonetizationPlan(JSON.stringify({ options: [{ kind: 'digital', title: '模板', firstStep: '做模板' }] })),
    /三种变现方案/,
  )
})

test('知识卡提示词写入逐字文案、版式与质量约束', () => {
  const prompt = buildGrowthImagePrompt({
    title: 'Ship faster',
    subtitle: 'A three-step checklist',
    points: ['Define scope', 'Review risks', 'Ship weekly'],
    visualPrompt: 'clean desk setup with soft daylight',
    language: 'en',
  })
  assert.equal(prompt.includes('high-detail editorial infographic'), true)
  assert.equal(prompt.includes('clean desk setup with soft daylight'), true)
  assert.equal(prompt.includes('「Ship faster」'), true)
  assert.equal(prompt.includes('「A three-step checklist」'), true)
  assert.equal(prompt.includes('「Review risks」'), true)
  assert.equal(prompt.includes('逐字逐行绘制'), true)
  assert.equal(prompt.includes('不要出现未列出的任何文字'), true)
  assert.throws(
    () =>
      buildGrowthImagePrompt({
        title: '',
        subtitle: 's',
        points: ['a', 'b', 'c'],
        visualPrompt: 'p',
        language: 'en',
      }),
    /图上主标题为空/,
  )
  assert.throws(
    () =>
      buildGrowthImagePrompt({
        title: 't',
        subtitle: 's',
        points: [],
        visualPrompt: 'p',
        language: 'zh',
      }),
    /图上要点为空/,
  )
})

test('Logo 提示词保持简单约束并拒绝空提示词', () => {
  const prompt = buildGrowthLogoPrompt('minimal bolt mark', 'en')
  assert.equal(prompt.includes('minimal bolt mark'), true)
  assert.equal(prompt.includes('no watermark'), true)
  assert.equal(prompt.includes('知识卡'), false)
  assert.throws(() => buildGrowthLogoPrompt('   ', 'en'), /为空/)
})
