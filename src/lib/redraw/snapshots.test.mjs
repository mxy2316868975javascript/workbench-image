import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '/api/relay/v1', model: 'gpt-image-2.6', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const { createDefaultDraft, ensurePublishPlan, panelSnapshotKey, promptForCover, promptForPanel } = await import(
  './draft.ts'
)
const { fallbackPublishPlan } = await import('./publish.ts')
const {
  briefsCopyBasisOf,
  briefsSignature,
  copyBasisOf,
  copySignature,
  evaluateBriefsStaleness,
  evaluateCoverStaleness,
  evaluatePanelStaleness,
  evaluatePublishStaleness,
  panelBriefSignature,
  resolveExportPrompts,
} = await import('./snapshots.ts')

const copy = [{ index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' }]
const briefs = [
  {
    index: 0,
    top: { description: '角色站在半开的木门前', expression: '眉头微皱', action: '身体前倾', gesture: '前肢抵住门板' },
    bottom: {
      description: '角色俯身在工作台前',
      expression: '眼睛看向纸面',
      action: '上身前倾',
      gesture: '前肢压住纸角',
    },
  },
]

function makeDraft() {
  const plan = fallbackPublishPlan(copy, null)
  return {
    ...createDefaultDraft(),
    draftId: 'redraw:h1',
    historyId: 'h1',
    copy,
    briefs,
    characterName: '豚啵啵',
    characterDescription: '蓝色小海豚',
    publish: {
      platforms: plan.platforms,
      cover: plan.cover,
      seriesTag: plan.seriesTag,
      activePlatform: 'xhs',
      generatedAt: '2026-12-28T00:00:00.000Z',
      model: 'm',
      warnings: [],
    },
    generation: { panels: {} },
  }
}

function addSnapshots(draft, characterRefCount = 1) {
  const top = promptForPanel(draft, characterRefCount, copy[0], briefs[0], 'top')
  const bottom = promptForPanel(draft, characterRefCount, copy[0], briefs[0], 'bottom')
  const cover = promptForCover(draft, characterRefCount, ensurePublishPlan(draft).cover)
  draft.generation = {
    panels: {
      [panelSnapshotKey(0, 'top')]: {
        prompt: top,
        copy: copy[0].top,
        brief: panelBriefSignature(briefs[0].top),
        generatedAt: '2026-12-28T00:00:00.000Z',
      },
      [panelSnapshotKey(0, 'bottom')]: {
        prompt: bottom,
        copy: copy[0].bottom,
        brief: panelBriefSignature(briefs[0].bottom),
        generatedAt: '2026-12-28T00:00:00.000Z',
      },
    },
    cover: {
      prompt: cover,
      title: draft.publish.cover.title,
      generatedAt: '2026-12-28T00:00:00.000Z',
    },
    publishBasedOn: { copy: copySignature(draft.copy), brief: briefsSignature(draft.briefs) },
  }
  return draft
}

test('快照匹配时面板、封面、发布文案都不过期', () => {
  const draft = addSnapshots(makeDraft())
  assert.equal(evaluatePanelStaleness(draft, 0, 'top', 1).stale, false)
  assert.equal(evaluatePanelStaleness(draft, 0, 'bottom', 1).stale, false)
  assert.equal(evaluateCoverStaleness(draft, 1).stale, false)
  assert.equal(evaluatePublishStaleness(draft).stale, false)
  const resolved = resolveExportPrompts(draft, 1, { composedIndexes: [0], coverGenerated: true })
  assert.deepEqual(resolved.stale, { panels: [], cover: false, publish: false })
  assert.deepEqual(resolved.warnings, [])
  assert.equal(resolved.coverPrompt, draft.generation.cover.prompt)
})

test('缺少快照时标记缺失，导出给出警告', () => {
  const draft = makeDraft()
  assert.deepEqual(evaluatePanelStaleness(draft, 0, 'top', 1).reasons, ['missing'])
  assert.deepEqual(evaluateCoverStaleness(draft, 1).reasons, ['missing'])
  assert.deepEqual(evaluatePublishStaleness(draft).reasons, ['missing'])
  const resolved = resolveExportPrompts(draft, 1, { composedIndexes: [0], coverGenerated: true })
  assert.equal(resolved.stale.cover, true)
  assert.equal(resolved.stale.publish, true)
  assert.equal(resolved.stale.panels.length, 2)
  assert.ok(resolved.warnings.some((warning) => warning.includes('缺少生成快照')))
  assert.ok(resolved.warnings.some((warning) => warning.includes('封面图片已过期')))
  assert.ok(resolved.warnings.some((warning) => warning.includes('发布文案/封面方案可能已过期')))
})

test('文案、分镜、角色或风格变化分别触发过期原因', () => {
  const draft = addSnapshots(makeDraft())
  draft.copy[0].top = '改过的上格文案'
  assert.deepEqual(evaluatePanelStaleness(draft, 0, 'top', 1).reasons, ['copy'])
  assert.equal(evaluatePublishStaleness(draft).reasons.includes('copy'), true)

  const briefDraft = addSnapshots(makeDraft())
  briefDraft.briefs[0].bottom.action = '侧身面向左侧木桌'
  assert.deepEqual(evaluatePanelStaleness(briefDraft, 0, 'bottom', 1).reasons, ['brief'])
  assert.equal(evaluatePublishStaleness(briefDraft).reasons.includes('brief'), true)

  const richDraft = addSnapshots(makeDraft())
  richDraft.briefs[0].top = { ...richDraft.briefs[0].top, scene: '旧木窗边的小书桌' }
  assert.deepEqual(evaluatePanelStaleness(richDraft, 0, 'top', 1).reasons, ['brief'])

  const styleDraft = addSnapshots(makeDraft())
  styleDraft.stylePrompt = '换成现代扁平插画风'
  assert.deepEqual(evaluatePanelStaleness(styleDraft, 0, 'top', 1).reasons, ['prompt'])
  assert.deepEqual(evaluateCoverStaleness(styleDraft, 1).reasons, ['prompt'])

  const titleDraft = addSnapshots(makeDraft())
  titleDraft.publish.cover.title = '改过的封面标题'
  assert.ok(evaluateCoverStaleness(titleDraft, 1).reasons.includes('title'))

  const characterDraft = addSnapshots(makeDraft())
  characterDraft.characterPrompt = '换了一个角色设定'
  assert.deepEqual(evaluatePanelStaleness(characterDraft, 0, 'top', 1).reasons, ['prompt'])
})

test('导出优先使用快照里的真实提示词，而不是按当前文案重算', () => {
  const draft = addSnapshots(makeDraft())
  const originalTopPrompt = draft.generation.panels['0:top'].prompt
  draft.copy[0].top = '新标题'
  const resolved = resolveExportPrompts(draft, 1, { composedIndexes: [0], coverGenerated: false })
  assert.equal(resolved.prompts[0].top, originalTopPrompt)
  assert.ok(resolved.warnings.some((warning) => warning.includes('文案已修改')))
  assert.equal(resolved.stale.cover, false)
})

test('新导演字段变化会触发分镜过期', () => {
  const draft = addSnapshots(makeDraft())
  draft.briefs[0].top = { ...draft.briefs[0].top, emotionBeat: '发现宝藏的惊喜' }
  assert.deepEqual(evaluatePanelStaleness(draft, 0, 'top', 1).reasons, ['brief'])
  const coverDraft = addSnapshots(makeDraft())
  coverDraft.briefs[0].top = { ...coverDraft.briefs[0].top, foreground: '左侧托盘虚化遮挡' }
  assert.equal(evaluatePublishStaleness(coverDraft).stale, true)

  const compositionDraft = addSnapshots(makeDraft())
  compositionDraft.briefs[0].top = {
    ...compositionDraft.briefs[0].top,
    composition: '主体位于画面左 1/3，占插画区高度约 60%',
  }
  assert.deepEqual(evaluatePanelStaleness(compositionDraft, 0, 'top', 1).reasons, ['brief'])

  const propDraft = addSnapshots(makeDraft())
  propDraft.briefs[0].top = {
    ...propDraft.briefs[0].top,
    props: [{ name: '陶罐', position: '角色右手边桌面', interaction: '扶住', occlusion: '无遮挡' }],
  }
  assert.deepEqual(evaluatePanelStaleness(propDraft, 0, 'top', 1).reasons, ['brief'])
})

test('文案改动后分镜过期检测按卡返回 index，未改动或无依据时不误报', () => {
  const draft = makeDraft()
  assert.deepEqual(evaluateBriefsStaleness(draft), [])
  const basis = briefsCopyBasisOf(draft.copy)
  assert.equal(basis[0], copyBasisOf(draft.copy[0]))
  const tracked = { ...draft, briefsCopyBasis: basis }
  assert.deepEqual(evaluateBriefsStaleness(tracked), [])
  tracked.copy = [{ ...tracked.copy[0], top: '改过的上格文案' }]
  assert.deepEqual(evaluateBriefsStaleness(tracked), [0])
  tracked.copy = [
    { ...tracked.copy[0], index: 0, top: 'a', bottom: 'b' },
    { index: 1, top: 'c', bottom: 'd' },
  ]
  tracked.briefsCopyBasis = { ...basis, 1: copyBasisOf({ top: 'c', bottom: '旧下格' }) }
  assert.deepEqual(evaluateBriefsStaleness(tracked), [0, 1])
})
