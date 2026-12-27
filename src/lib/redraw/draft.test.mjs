import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  buildDraftPrompts,
  characterPromptOf,
  createDefaultDraft,
  ensurePublishPlan,
  normalizeDraft,
  promptForCover,
  promptForPanel,
} = await import('./draft.ts')

const copy = [{ index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' }]
const brief = {
  index: 0,
  top: { description: '角色站在奇珍柜前', expression: '沉思', action: '俯身端详', gesture: '托腮' },
  bottom: { description: '角色伏在木桌前', expression: '专注', action: '低头书写', gesture: '按住纸角' },
}

test('默认草稿带 historyId 占位和默认风格', () => {
  const draft = createDefaultDraft()
  assert.equal(draft.historyId, '')
  assert.equal(draft.draftId, 'redraw:scratch')
  assert.ok(draft.stylePrompt.length > 0)
  assert.ok(draft.updatedAt)
})

test('旧草稿缺 historyId 时补空串，旧分镜迁移且保留其它字段', () => {
  const draft = normalizeDraft({
    draftId: 'redraw:legacy',
    url: 'https://xhslink.com/o/demo',
    copy,
    briefs: [{ index: 0, top: '旧上格分镜', bottom: '旧下格分镜' }],
    selected: [0],
    stylePrompt: '',
  })
  assert.equal(draft.historyId, '')
  assert.equal(draft.draftId, 'redraw:legacy')
  assert.equal(draft.briefs[0]?.top.description, '旧上格分镜')
  assert.equal(draft.briefs[0]?.top.expression, '')
  assert.ok(draft.stylePrompt.length > 0)
  assert.equal(draft.publish, null)
})

test('normalizeDraft 保留 historyId 与发布文案，垃圾输入回退默认草稿', () => {
  const publish = { platforms: {}, cover: {}, activePlatform: 'xhs', generatedAt: '', model: 'm', warnings: [] }
  const draft = normalizeDraft({ historyId: 'h1', draftId: 'redraw:h1', publish, copy })
  assert.equal(draft.historyId, 'h1')
  assert.equal(draft.publish?.model, 'm')
  assert.equal(normalizeDraft(null).historyId, '')
  assert.deepEqual(normalizeDraft('bad').copy, [])
})

test('ensurePublishPlan 缺发布文案时生成兜底方案，已有则原样返回', () => {
  const draft = { ...createDefaultDraft(), copy }
  const plan = ensurePublishPlan(draft)
  assert.equal(plan.model, '兜底模板')
  assert.ok(plan.platforms.xhs?.primaryTitle)
  const custom = { ...plan, model: 'custom' }
  assert.equal(ensurePublishPlan({ ...draft, publish: custom }).model, 'custom')
})

test('角色提示与分镜提示词由草稿派生', () => {
  const draft = {
    ...createDefaultDraft(),
    copy,
    briefs: [brief],
    characterName: '豚啵啵',
    characterDescription: '蓝色小海豚',
  }
  assert.ok(characterPromptOf(draft).includes('豚啵啵'))
  const top = promptForPanel(draft, 1, copy[0], brief, 'top')
  assert.ok(top.includes('沉思'))
  assert.ok(top.includes('俯身端详'))
  assert.ok(top.includes('托腮'))
  const prompts = buildDraftPrompts(draft, 1)
  assert.equal(prompts.length, 1)
  assert.ok(prompts[0]?.top.includes('奇珍柜'))
  assert.ok(prompts[0]?.bottom.includes('木桌'))
  const coverPlan = ensurePublishPlan(draft).cover
  const cover = promptForCover(draft, 1, coverPlan)
  assert.ok(cover.includes('封面大标题后期叠加'))
  assert.ok(cover.includes(coverPlan.expression))
  assert.ok(cover.includes(coverPlan.gesture))
})
