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
      cover: { prompt: 'cp', title: 't', subtitle: '旧副标题', generatedAt: '2026-12-28T00:00:00.000Z' },
      publishBasedOn: { copy: 'c', brief: 'b' },
    },
  }
  const draft = normalizeDraft(raw)
  assert.equal(isLegacyTextDraft(raw), true)
  assert.equal('textSource' in draft, false)
  assert.deepEqual(Object.keys(draft.generation?.panels ?? {}), ['0:top'])
  assert.equal(draft.generation?.cover?.prompt, 'cp')
  assert.equal('subtitle' in (draft.generation?.cover ?? {}), false)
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

test('角色自带画风默认关闭，只有显式开启才覆盖工作流默认复古图鉴', () => {
  const defaultDraft = normalizeDraft({
    stylePrompt: '工作流默认风格',
    styleOverride: { prompt: '亮面卡通风', useStyleReference: false },
  })
  assert.equal(defaultDraft.useCharacterStyle, false)
  assert.equal(defaultDraft.styleOverride, null)
  assert.equal(stylePromptOf(defaultDraft), '工作流默认风格')
  assert.equal(styleReferenceEnabled(defaultDraft), true)

  const enabled = normalizeDraft({
    stylePrompt: '工作流默认风格',
    useCharacterStyle: true,
    styleOverride: { prompt: '亮面卡通风', useStyleReference: false },
  })
  assert.equal(enabled.useCharacterStyle, true)
  assert.deepEqual(enabled.styleOverride, { prompt: '亮面卡通风', useStyleReference: false })
  assert.equal(stylePromptOf(enabled), '亮面卡通风')
  assert.equal(styleReferenceEnabled(enabled), false)

  const legacy = normalizeDraft({ stylePrompt: '工作流默认风格' })
  assert.equal(legacy.styleOverride, null)
  assert.equal(stylePromptOf(legacy), '工作流默认风格')
  assert.equal(styleReferenceEnabled(legacy), true)

  const invalid = normalizeDraft({
    useCharacterStyle: true,
    styleOverride: { prompt: '  ', useStyleReference: true },
  })
  assert.equal(invalid.styleOverride, null)
})

test('normalizeDraft 恢复系列视觉规划、质量反馈并兼容旧草稿', () => {
  const raw = {
    copy,
    seriesPlan: {
      visualConcept: '整组日常片段',
      palette: '暖赭与灰蓝',
      recurringMotifs: ['陶罐', '窗棂'],
      cards: [
        {
          index: 0,
          scene: '旧木窗边',
          lighting: '左侧暖光',
          palette: '暖赭',
          shot: '全身侧身',
          propMotif: '陶罐与干叶',
          stagingHint: '围巾沾水珠',
        },
      ],
      model: '测试模型',
    },
    characterQaFeedback: { 0: ' 缺少前景层次 ', 1: '   ', bad: '忽略' },
    coverQaFeedback: ' 背景太空 ',
  }
  const draft = normalizeDraft(raw)
  assert.equal(draft.seriesPlan?.cards.length, 1)
  assert.equal(draft.seriesPlan?.cards[0]?.scene, '旧木窗边')
  assert.equal(draft.seriesPlan?.visualConcept, '整组日常片段')
  assert.deepEqual(draft.characterQaFeedback, { 0: '缺少前景层次' })
  assert.equal(draft.coverQaFeedback, '背景太空')
  assert.equal(normalizeDraft({}).seriesPlan, null)
  assert.deepEqual(normalizeDraft({}).characterQaFeedback, {})
  assert.equal(normalizeDraft({}).coverQaFeedback, '')

  const withPlan = {
    ...createDefaultDraft(),
    copy,
    briefs: [
      {
        index: 0,
        top: {
          description: '角色在窗边',
          expression: '眉头微皱',
          action: '侧身指向陶罐',
          gesture: '前肢抬起',
          scene: '旧木窗边的小书桌',
          lighting: '左侧暖黄侧光',
          layers: '前景桌沿遮挡，中景角色，背景窗棂',
        },
        bottom: {
          description: '角色在桌前',
          expression: '眼睛看向纸面',
          action: '上身前倾',
          gesture: '前肢抵住桌沿',
          scene: '铺着亚麻布的木桌一角',
          lighting: '顶部暖黄吊灯',
          layers: '前景纸张遮挡，中景角色，背景书架',
        },
      },
    ],
    seriesPlan: normalizeDraft(raw).seriesPlan,
    characterQaFeedback: { 0: '缺少前景层次' },
  }
  const panel = promptForPanel(withPlan, 1, copy[0], withPlan.briefs[0], 'top')
  assert.ok(panel.includes('场景与环境：旧木窗边的小书桌'))
  assert.ok(panel.includes('光影与氛围：左侧暖黄侧光'))
  assert.ok(panel.includes('画面层次：前景桌沿遮挡'))
  assert.ok(panel.includes('上一版角色质检问题：缺少前景层次'))
  const cover = promptForCover(withPlan, 1, ensurePublishPlan(withPlan).cover)
  assert.ok(cover.includes('系列视觉规划：整组视觉概念：整组日常片段'))
})

test('旧草稿发布封面带 subtitle 时加载清洗掉该字段', () => {
  const draft = normalizeDraft({
    copy,
    publish: {
      platforms: {},
      cover: {
        title: '旧标题',
        subtitle: '旧副标题',
        expression: '委屈',
        action: '抱膝',
        gesture: '指向标题',
        props: ['旧书'],
        composition: '居中',
        scene: '旧房间',
        lighting: '暖光',
        layers: '前景书本',
        staging: '围巾',
        ctrReason: '反差',
      },
      activePlatform: 'xhs',
      generatedAt: '2026-12-28T00:00:00.000Z',
      model: '旧模型',
      warnings: [],
    },
  })
  assert.ok(draft.publish?.cover)
  assert.equal(draft.publish.cover.title, '旧标题')
  assert.equal('subtitle' in draft.publish.cover, false)
  assert.equal(JSON.stringify(draft.publish.cover).includes('旧副标题'), false)
})

test('旧草稿发布标签按新规则收敛为恰好 3 个（核心+方法+系列）', () => {
  const draft = normalizeDraft({
    copy,
    publish: {
      platforms: {
        xhs: {
          primaryTitle: '标题',
          body: '正文',
          titles: [{ text: '标题', type: '主题', reason: '', score: 80 }],
          tags: ['#心理学', '#内耗', '#先做五分钟', '#多余标签', '#模型系列'],
          tagItems: [
            { tag: '#心理学', tier: 'core', reason: '核心' },
            { tag: '#内耗', tier: 'niche', reason: '精准' },
            { tag: '#先做五分钟', tier: 'method', reason: '方法' },
            { tag: '#多余标签', tier: 'method', reason: '多余' },
            { tag: '#模型系列', tier: 'series', reason: '系列' },
          ],
        },
        tiktok: {
          primaryTitle: 'Title',
          body: 'Body',
          titles: [],
          tags: ['#psychology', '#overthinking', '#takeaction', '#extra'],
        },
      },
      cover: {},
      seriesTag: { zh: '#心理学上有一个真相', en: '#psychologytruths' },
      activePlatform: 'xhs',
      generatedAt: '',
      model: 'm',
      warnings: [],
    },
  })
  const xhs = draft.publish?.platforms.xhs
  assert.equal(xhs?.tags.length, 3)
  assert.deepEqual(xhs?.tags, ['#心理学', '#先做五分钟', '#心理学上有一个真相'])
  assert.deepEqual(
    xhs?.tagItems?.map((item) => item.tier),
    ['core', 'method', 'series'],
  )
  const tiktok = draft.publish?.platforms.tiktok
  assert.equal(tiktok?.tags.length, 3)
  assert.equal(tiktok?.tagItems?.length, 3)
  assert.equal(tiktok?.tagItems?.[2]?.tier, 'series')
})

test('normalizeDraft 保留系列规划新字段并按配角权限清理配角', () => {
  const draft = normalizeDraft({
    copy,
    characterPrompt: '阿团\n可变：表情、姿势\n禁改：不出现第二角色',
    seriesPlan: {
      cards: [
        {
          index: 0,
          scene: '客厅',
          landmark: '沙发旁茶几',
          foreground: '茶几边缘遮挡',
          lighting: '左侧暖光',
          palette: '暖赭',
          shot: '七分身侧身',
          emotionBeat: '好奇',
          storyAction: '指向茶几',
          propMotif: '茶杯、书本',
          characterChange: '戴围巾、捧茶杯',
          companion: '小水滴精灵（帮手）：递茶杯',
        },
      ],
      visualConcept: '日常',
      palette: '暖色',
      recurringMotifs: ['茶杯'],
      model: 'm',
    },
  })
  assert.equal(draft.seriesPlan?.cards[0]?.landmark, '沙发旁茶几')
  assert.equal(draft.seriesPlan?.cards[0]?.emotionBeat, '好奇')
  assert.ok(draft.seriesPlan?.cards[0]?.companion.includes('无额外配角'))
})

test('提问起稿：恢复旧发布草稿时封面标题强制锁定为问题', () => {
  const restored = normalizeDraft({
    question: '为什么越睡越累？',
    copy,
    publish: { cover: { title: '模型生成的旧标题' } },
  })
  assert.equal(restored.publish?.cover.title, '为什么越睡越累？')

  const locked = ensurePublishPlan({
    ...restored,
    publish: { ...restored.publish, cover: { ...restored.publish?.cover, title: '旧标题' } },
  })
  assert.equal(locked.cover.title, '为什么越睡越累？')
})

test('单格提示词始终带入本格原始文案语义', () => {
  const draft = createDefaultDraft()
  const prompt = promptForPanel(draft, 1, copy[0], undefined, 'top')
  assert.ok(prompt.includes('文案语义'))
  assert.ok(prompt.includes('心理学上有一个真相'))
  assert.ok(prompt.includes('绝对不要画成文字'))
})

test('normalizeDraft 保留分镜文案依据与新导演字段并透传到提示词', () => {
  const draft = normalizeDraft({
    copy,
    briefsCopyBasis: { 0: '["a","b"]', bad: 1 },
    briefsGeneratedAt: '2026-12-29T00:00:00.000Z',
    briefs: [
      {
        index: 0,
        top: {
          description: '角色在窗边',
          composition: '主体位于画面左 1/3，占插画区高度约 60%',
          backgroundDetails: ['墙面旧地图', '窗台薄荷'],
          palette: '主色暖赭与米黄，点缀砖红',
          props: [{ name: '陶罐', position: '角色右手边桌面', interaction: '扶住', occlusion: '无遮挡' }],
          editedFields: ['scene'],
        },
        bottom: { description: '角色在桌前' },
      },
    ],
  })
  assert.deepEqual(draft.briefsCopyBasis, { 0: '["a","b"]' })
  assert.equal(draft.briefsGeneratedAt, '2026-12-29T00:00:00.000Z')
  const top = draft.briefs[0]?.top
  assert.equal(top?.composition, '主体位于画面左 1/3，占插画区高度约 60%')
  assert.deepEqual(top?.backgroundDetails, ['墙面旧地图', '窗台薄荷'])
  assert.equal(top?.palette, '主色暖赭与米黄，点缀砖红')
  assert.equal(top?.props?.[0]?.position, '角色右手边桌面')
  assert.deepEqual(top?.editedFields, ['scene'])
  const prompt = promptForPanel(
    { ...createDefaultDraft(), copy, briefs: draft.briefs },
    1,
    copy[0],
    draft.briefs[0],
    'top',
  )
  assert.ok(prompt.includes('主体位于画面左 1/3'))
  assert.ok(prompt.includes('1. 陶罐：位于角色右手边桌面'))
  assert.ok(prompt.includes('背景陈设：墙面旧地图、窗台薄荷'))
  assert.ok(prompt.includes('色彩：主色暖赭与米黄，点缀砖红'))
})
