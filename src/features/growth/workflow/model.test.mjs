import assert from 'node:assert/strict'
import test from 'node:test'
import { createGrowthDraft } from '../../../lib/growth/types.ts'
import { accountVersionOf, contentVersionOf, nicheVersionOf, referencesVersionOf } from '../../../lib/growth/version.ts'
import { canRunNode, deriveGrowthNodes, GROWTH_EDGES, GROWTH_NODE_IDS, nextGrowthStep } from './model.ts'

function withNiche(draft) {
  draft.nicheVersion = nicheVersionOf(draft)
  draft.nicheBrief = {
    niche: 'AI 生产力工具',
    audience: '独立开发者',
    pillars: ['工具测评', '工作流'],
    keywords: ['ai tools'],
    positioning: '帮独立开发者少加班',
  }
  draft.nicheConfirmedVersion = draft.nicheVersion
  return draft
}

function withAccount(draft) {
  draft.account = {
    displayName: 'AI 省时站',
    username: 'ai_saver',
    bio: '用 AI 少加班',
    logoPrompt: 'minimal bolt logo',
  }
  draft.accountVersion = accountVersionOf(draft)
  draft.accountConfirmedVersion = draft.accountVersion
  return draft
}

function withResearch(draft) {
  draft.references = [
    {
      id: 'r1',
      text: '爆款正文',
      url: '',
      note: '',
      analysis: {
        hook: '钩子',
        painPoint: '痛点',
        structure: ['开头'],
        cta: '关注',
        whyViral: ['具体原因'],
      },
    },
  ]
  draft.researchSummary = ['共性一']
  draft.researchVersion = referencesVersionOf(draft)
  draft.researchConfirmedVersion = draft.researchVersion
  return draft
}

function withContent(draft) {
  const version = contentVersionOf(draft)
  draft.posts = [
    {
      id: 'p1',
      referenceId: 'r1',
      hook: '三条命令省两小时',
      caption: '正文',
      tags: ['ai'],
      cta: '收藏',
      imagePrompt: 'clean desk',
      imageId: null,
      imageStatus: 'idle',
      imageError: null,
      contentVersion: version,
    },
  ]
  draft.confirmedContentVersion = version
  return draft
}

function completeDraft() {
  const draft = createGrowthDraft()
  draft.nicheInput = 'AI 生产力'
  withNiche(draft)
  withAccount(draft)
  withResearch(draft)
  withContent(draft)
  draft.schedule = [{ postId: 'p1', day: 1, time: '19:00' }]
  draft.maintenance = {
    replies: [{ scenario: '求链接', reply: '看简介' }],
    checklist: ['每天回复评论'],
  }
  draft.maintenanceVersion = contentVersionOf(draft)
  draft.monetization = {
    options: [
      { kind: 'digital', title: '模板', firstStep: '做模板', notes: '' },
      { kind: 'affiliate', title: '联盟', firstStep: '申请', notes: '' },
      { kind: 'brand', title: '喊话', firstStep: '案例', notes: '' },
    ],
    selectedKind: 'digital',
  }
  draft.monetizationVersion = nicheVersionOf(draft)
  return draft
}

test('8 个固定节点与单向主链', () => {
  assert.equal(GROWTH_NODE_IDS.length, 8)
  assert.deepEqual(GROWTH_NODE_IDS, [
    'niche',
    'account',
    'research',
    'remix',
    'visual',
    'schedule',
    'engage',
    'monetize',
  ])
  assert.equal(GROWTH_EDGES.length, 7)
  assert.equal(GROWTH_EDGES[0].source, 'niche')
  assert.equal(GROWTH_EDGES[6].target, 'monetize')
})

test('空草稿停在填写细分领域', () => {
  const draft = createGrowthDraft()
  const step = nextGrowthStep(draft)
  assert.equal(step.kind, 'wait')
  assert.equal(step.node, 'niche')
  const nodes = deriveGrowthNodes({ draft, run: {} })
  assert.equal(nodes.find((node) => node.id === 'niche')?.status, 'idle')
  assert.equal(canRunNode('niche', draft), false)
})

test('填写方向后可生成定位，生成后等待人工确认', () => {
  const draft = createGrowthDraft()
  draft.nicheInput = 'AI 生产力'
  assert.equal(nextGrowthStep(draft).kind, 'action')
  assert.equal(nextGrowthStep(draft).action, 'niche')
  assert.equal(deriveGrowthNodes({ draft, run: {} }).find((node) => node.id === 'niche')?.status, 'ready')

  withNiche(draft)
  draft.nicheConfirmedVersion = ''
  const nodes = deriveGrowthNodes({ draft, run: {} })
  assert.equal(nodes.find((node) => node.id === 'niche')?.status, 'waiting_human')
  const step = nextGrowthStep(draft)
  assert.equal(step.kind, 'wait')
  assert.equal(step.message, '确认定位方案后继续')
  assert.equal(canRunNode('account', draft), false)
})

test('全链路按节点依次推进并最终完成', () => {
  const draft = createGrowthDraft()
  draft.nicheInput = 'AI 生产力'
  withNiche(draft)
  assert.equal(nextGrowthStep(draft).action, 'account')

  withAccount(draft)
  draft.accountConfirmedVersion = ''
  assert.equal(nextGrowthStep(draft).kind, 'wait')
  assert.equal(nextGrowthStep(draft).message, '确认账号包装后继续')
  draft.accountConfirmedVersion = draft.accountVersion
  assert.equal(nextGrowthStep(draft).kind, 'wait')
  assert.equal(nextGrowthStep(draft).message, '至少添加一条对标内容')
  assert.equal(canRunNode('research', draft), true)

  withResearch(draft)
  draft.researchConfirmedVersion = ''
  assert.equal(nextGrowthStep(draft).kind, 'wait')
  assert.equal(nextGrowthStep(draft).message, '确认对标拆解后继续')
  draft.researchConfirmedVersion = draft.researchVersion
  assert.equal(nextGrowthStep(draft).action, 'remix')

  withContent(draft)
  draft.confirmedContentVersion = ''
  assert.equal(nextGrowthStep(draft).kind, 'wait')
  assert.equal(nextGrowthStep(draft).message, '确认文案后继续')
  draft.confirmedContentVersion = contentVersionOf(draft)
  assert.equal(nextGrowthStep(draft).kind, 'wait')
  assert.equal(nextGrowthStep(draft).node, 'schedule')

  draft.schedule = [{ postId: 'p1', day: 1, time: '19:00' }]
  assert.equal(nextGrowthStep(draft).action, 'engage')
  draft.maintenance = {
    replies: [{ scenario: '求链接', reply: '看简介' }],
    checklist: ['每天回复评论'],
  }
  draft.maintenanceVersion = contentVersionOf(draft)
  assert.equal(nextGrowthStep(draft).action, 'monetize')
  draft.monetization = {
    options: [
      { kind: 'digital', title: '模板', firstStep: '做模板', notes: '' },
      { kind: 'affiliate', title: '联盟', firstStep: '申请', notes: '' },
      { kind: 'brand', title: '喊话', firstStep: '案例', notes: '' },
    ],
    selectedKind: 'digital',
  }
  draft.monetizationVersion = nicheVersionOf(draft)
  assert.deepEqual(nextGrowthStep(draft), { kind: 'done' })

  draft.posts[0].imageStatus = 'done'
  draft.posts[0].imageId = 'img-1'
  const nodes = deriveGrowthNodes({ draft, run: {} })
  for (const node of nodes) {
    assert.equal(node.status, 'success', `${node.id} 应为成功`)
  }
})

test('定位输入变化后上游过期且需要重新生成', () => {
  const draft = completeDraft()
  draft.nicheInput = '健身减脂'
  assert.equal(nextGrowthStep(draft).action, 'niche')
  const nodes = deriveGrowthNodes({ draft, run: {} })
  assert.equal(nodes.find((node) => node.id === 'niche')?.status, 'warning')
  assert.equal(nodes.find((node) => node.id === 'remix')?.status, 'warning')
})

test('配图失败会给出警告并停在配图节点', () => {
  const draft = completeDraft()
  draft.schedule = []
  draft.posts[0].imageStatus = 'error'
  draft.posts[0].imageError = '网络错误'
  const step = nextGrowthStep(draft)
  assert.equal(step.kind, 'wait')
  assert.equal(step.node, 'visual')
  assert.equal(step.message.includes('失败'), true)
  const nodes = deriveGrowthNodes({ draft, run: {} })
  assert.equal(nodes.find((node) => node.id === 'visual')?.status, 'warning')
})

test('运行态覆盖节点状态并透出子步骤进度', () => {
  const draft = createGrowthDraft()
  draft.nicheInput = 'AI 生产力'
  const nodes = deriveGrowthNodes({
    draft,
    run: {
      niche: {
        status: 'running',
        substep: 'generate',
        done: null,
        total: null,
        detail: '已接收 120 字 · 3s',
        error: null,
        startedAt: 1,
      },
    },
  })
  const niche = nodes.find((node) => node.id === 'niche')
  assert.equal(niche.status, 'running')
  assert.equal(niche.substeps[0].status, 'running')
  assert.equal(niche.substeps[0].detail, '已接收 120 字 · 3s')
  assert.equal(niche.substeps[1].status, 'pending')
})
