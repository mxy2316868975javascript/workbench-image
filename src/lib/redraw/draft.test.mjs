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
  isLegacyTextDraft,
  normalizeCopyItems,
  normalizeDraft,
  promptForCover,
  promptForPanel,
  sourceImageIndexOf,
  stylePromptOf,
  styleReferenceEnabled,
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

test('链接输入草稿持久化字段：urlInput 默认空串并从旧 url 迁移', () => {
  const blank = createDefaultDraft()
  assert.equal(blank.urlInput, '')
  assert.deepEqual(blank.generation?.panels, {})
  assert.equal(normalizeDraft({ url: 'https://xhslink.com/o/demo' }).urlInput, 'https://xhslink.com/o/demo')
  assert.equal(normalizeDraft({ url: 'https://xhslink.com/o/demo', urlInput: '' }).urlInput, '')
  assert.equal(normalizeDraft({ url: '', urlInput: '待解析链接文字' }).urlInput, '待解析链接文字')
})

test('generation 快照保留，旧 textSource 在迁移时被移除', () => {
  const raw = {
    draftId: 'redraw:h1',
    historyId: 'h1',
    textSource: { title: '停止内耗', rawText: '完整文案原文' },
    generation: {
      panels: {
        '0:top': { prompt: 'p', copy: '上', brief: 'b', generatedAt: '2026-12-28T00:00:00.000Z' },
        '0:bottom': { prompt: '', copy: '下', brief: 'b', generatedAt: '' },
      },
      cover: { prompt: 'cp', title: 't', subtitle: 's', generatedAt: '2026-12-28T00:00:00.000Z' },
      publishBasedOn: { copy: 'c', brief: 'b' },
    },
  }
  const draft = normalizeDraft(raw)
  assert.equal(isLegacyTextDraft(raw), true)
  assert.equal('textSource' in draft, false)
  assert.deepEqual(Object.keys(draft.generation?.panels ?? {}), ['0:top'])
  assert.equal(draft.generation?.cover?.prompt, 'cp')
  assert.deepEqual(draft.generation?.publishBasedOn, { copy: 'c', brief: 'b' })
  assert.equal(isLegacyTextDraft({ textSource: null }), false)
})

test('旧文案项迁移补齐来源字段并保留原 index，新来源字段原样保留', () => {
  const draft = normalizeDraft({
    copy: [
      { index: 0, top: '旧上格', bottom: '旧下格' },
      {
        index: 2,
        top: '链接上格',
        bottom: '链接下格',
        sourceImageIndex: null,
        sourceLayout: 'link-text',
        origin: 'link-text',
      },
      {
        index: 3,
        top: '拆分上格',
        bottom: '拆分下格',
        sourceImageIndex: 1,
        sourceLayout: 'multi',
        origin: 'split',
        inferredBottom: true,
      },
    ],
  })
  const legacy = draft.copy[0]
  assert.equal(legacy.index, 0)
  assert.equal(legacy.sourceImageIndex, 0)
  assert.equal(legacy.sourceLayout, 'two-panel')
  assert.equal(legacy.origin, 'original')
  assert.equal(legacy.inferredBottom, false)
  assert.equal(draft.copy[1]?.sourceImageIndex, null)
  assert.equal(draft.copy[1]?.sourceLayout, 'link-text')
  assert.equal(draft.copy[1]?.origin, 'link-text')
  assert.equal(draft.copy[2]?.sourceImageIndex, 1)
  assert.equal(draft.copy[2]?.inferredBottom, true)
  assert.equal(draft.copy[2]?.index, 3)
  assert.equal(sourceImageIndexOf({ index: 5, top: '', bottom: '' }), 5)
  assert.equal(sourceImageIndexOf({ index: 5, top: '', bottom: '', sourceImageIndex: null }), null)
  assert.equal(normalizeCopyItems('bad').length, 0)
})

test('提问起稿字段：question 默认空串，迁移 trim 并保留 question 来源文案', () => {
  const blank = createDefaultDraft()
  assert.equal(blank.question, '')
  assert.equal(normalizeDraft({ question: '  为什么越睡越累？  ' }).question, '为什么越睡越累？')
  assert.equal(normalizeDraft({ question: 123 }).question, '')
  const draft = normalizeDraft({
    question: '为什么越睡越累？',
    copy: [
      {
        index: 0,
        top: '为什么越睡越累',
        bottom: '不是睡得少，是睡前想太多',
        sourceImageIndex: null,
        sourceLayout: 'text',
        origin: 'question',
      },
    ],
  })
  assert.equal(draft.copy[0]?.origin, 'question')
  assert.equal(draft.copy[0]?.sourceLayout, 'text')
  assert.equal(draft.copy[0]?.sourceImageIndex, null)
  assert.equal('origin' in normalizeCopyItems([{ index: 0, top: 'a', bottom: 'b', origin: 'bad' }])[0], true)
  assert.equal(normalizeCopyItems([{ index: 0, top: 'a', bottom: 'b', origin: 'bad' }])[0]?.origin, 'original')
})

test('角色自带画风覆盖：normalizeDraft 保留并优先于工作流默认风格', () => {
  const draft = normalizeDraft({
    stylePrompt: '工作流默认风格',
    styleOverride: { prompt: '亮面卡通风', useStyleReference: false },
  })
  assert.deepEqual(draft.styleOverride, { prompt: '亮面卡通风', useStyleReference: false })
  assert.equal(stylePromptOf(draft), '亮面卡通风')
  assert.equal(styleReferenceEnabled(draft), false)

  const legacy = normalizeDraft({ stylePrompt: '工作流默认风格' })
  assert.equal(legacy.styleOverride, null)
  assert.equal(stylePromptOf(legacy), '工作流默认风格')
  assert.equal(styleReferenceEnabled(legacy), true)

  const invalid = normalizeDraft({ styleOverride: { prompt: '  ', useStyleReference: true } })
  assert.equal(invalid.styleOverride, null)
})
