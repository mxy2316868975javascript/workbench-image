import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCastPanelPrompt,
  collectPanelTargets,
  comicContentHash,
  comicDraftForLanguage,
  createDefaultComicDraft,
  createPageDraft,
  defaultTitleFontFamily,
  isExportCurrent,
  isQaConfirmed,
  pagesFromStoryboard,
  panelGenerationBlocker,
  patchDraftPublish,
  publishLimits,
  publishMetaIssues,
  remapComicDraftImageIds,
  sanitizeComicDraft,
  switchContentLanguage,
  titleFontFamily,
} from './comic.ts'

test('v1 draft gains a cast, project style, image options and panel ids', () => {
  const draft = sanitizeComicDraft({
    version: 1,
    character: { description: '白鹅', style: '水彩', referenceDataUrl: 'data:image/png;base64,xx' },
    quality: 'high',
    candidateCount: 4,
    script: { source: '长文', brief: null, beats: [], pagePlan: [], storyboard: [] },
    pages: [
      {
        id: 'p1',
        panels: [
          {
            scene: '上格',
            title: '标题',
            useReference: true,
            selectedImage: 'data:image/png;base64,yy',
            selectedImageId: 'img-1',
          },
          {},
        ],
      },
    ],
  })

  assert.ok(draft)
  assert.equal(draft.version, 3)
  assert.equal(draft.style, '水彩')
  assert.equal(draft.cast.length, 1)
  assert.equal(draft.cast[0].description, '白鹅')
  assert.equal(draft.imageOptions.consistency.mode, 'auto-retry')
  assert.equal(draft.pages[0].panels[0].selectedImageId, 'img-1')
  assert.equal(draft.pages[0].panels[1].selectedImageId, null)
  assert.deepEqual(draft.pages[0].panels[0].referenceIds, [])
  assert.equal(draft.pages[0].panels[0].action, '')
  assert.equal(draft.pages[0].panels[0].expression, '')
  assert.deepEqual(draft.publish, {
    title: '',
    caption: '',
    tags: [],
    coverImageId: null,
    generatedAt: null,
    qaConfirmedHash: null,
    qaConfirmedAt: null,
    exportedHash: null,
    exportedAt: null,
  })
  assert.equal(draft.note, null)
  assert.equal(draft.script.storyboardReviewedHash, null)
})

test('cast prompt keeps each character separate and appends negative words', () => {
  const prompt = buildCastPanelPrompt(
    [
      { id: 'a', cardId: null, name: '鹅叔', description: '白鹅，绿衬衫', referenceIds: [] },
      { id: 'b', cardId: null, name: '鹅婶', description: '白鹅，粉裙子', referenceIds: [] },
    ],
    '水彩纸纹',
    '两人站在雨里',
    { negativePrompt: '不要文字' },
  )

  assert.match(prompt, /鹅叔：白鹅，绿衬衫/)
  assert.match(prompt, /鹅婶：白鹅，粉裙子/)
  assert.match(prompt, /不要把角色特征融合或互换/)
  assert.match(prompt, /不要出现：不要文字/)
})

test('applying storyboard keeps per-panel prompt override, cast and references', () => {
  const existing = [
    {
      id: 'p1',
      panels: [
        {
          scene: '旧上格',
          title: '旧标题',
          useReference: true,
          selectedImage: null,
          selectedImageId: 'img-a',
          promptOverride: '自定义',
          castIds: ['cast-1'],
          referenceIds: ['ref-1'],
        },
        {
          scene: '旧下格',
          title: '旧标题',
          useReference: true,
          selectedImage: null,
          selectedImageId: 'img-b',
          promptOverride: null,
          castIds: [],
          referenceIds: [],
        },
      ],
    },
  ]

  const pages = pagesFromStoryboard(
    [
      {
        pageId: 'p1',
        panels: [
          { headline: '新上格', scene: '新上格画面' },
          { headline: '新下格', scene: '新下格画面' },
        ],
      },
    ],
    existing,
  )

  assert.equal(pages[0].panels[0].selectedImageId, 'img-a')
  assert.equal(pages[0].panels[0].promptOverride, '自定义')
  assert.deepEqual(pages[0].panels[0].castIds, ['cast-1'])
  assert.deepEqual(pages[0].panels[0].referenceIds, ['ref-1'])
  assert.equal(pages[0].panels[1].selectedImageId, 'img-b')
})

test('cast prompt includes caption and performance without rendering text', () => {
  const prompt = buildCastPanelPrompt(
    [{ id: 'a', cardId: null, name: '阿团', description: 'Q 版古风少女', referenceIds: [] }],
    '暖纸画风',
    '古代书房',
    {
      caption: '读书大运未到，先把书垫桌脚',
      action: '趴在桌上，手垂在桌边',
      expression: '半睁眼，嘴角向下',
      shot: '3/4 侧中景',
      composition: '主体偏左，顶部留白',
      props: '线装书',
    },
  )

  assert.match(prompt, /\[文案\]/)
  assert.match(prompt, /只作为表演依据/)
  assert.match(prompt, /动作：趴在桌上，手垂在桌边/)
  assert.match(prompt, /表情：半睁眼，嘴角向下/)
  assert.match(prompt, /景别：3\/4 侧中景/)
  assert.match(prompt, /道具：线装书/)
  assert.match(prompt, /不要对称站桩/)
})

test('pagesFromStoryboard maps performance fields', () => {
  const pages = pagesFromStoryboard(
    [
      {
        pageId: 'p1',
        panels: [
          {
            headline: '上格',
            action: '趴在桌上',
            expression: '半睁眼',
            scene: '书房',
            shot: '中景',
            composition: '偏左',
            props: '线装书',
          },
          {
            headline: '下格',
            action: '把书塞到桌脚',
            expression: '面无表情',
            scene: '桌下',
            shot: '低机位',
            composition: '居中',
            props: '桌脚',
          },
        ],
      },
    ],
    [],
  )

  assert.equal(pages[0].panels[0].action, '趴在桌上')
  assert.equal(pages[0].panels[0].expression, '半睁眼')
  assert.equal(pages[0].panels[0].shot, '中景')
  assert.equal(pages[0].panels[0].composition, '偏左')
  assert.equal(pages[0].panels[0].props, '线装书')
  assert.equal(pages[0].panels[1].title, '下格')
})

test('publish meta requires the same five tags as QA', () => {
  const draft = createDefaultComicDraft()
  assert.deepEqual(publishMetaIssues(draft.publish), ['标题为空', '正文为空', '标签少于 5 个'])
  draft.publish = {
    ...draft.publish,
    title: '标题',
    caption: '正文',
    tags: ['a', 'b', 'c', 'd', 'e'],
  }
  assert.deepEqual(publishMetaIssues(draft.publish), [])
})

test('content hash ignores confirmation fields and changes with exported content', () => {
  const draft = createDefaultComicDraft()
  draft.publish = { ...draft.publish, title: '标题', caption: '正文', tags: ['a', 'b', 'c', 'd', 'e'] }
  const baseline = comicContentHash(draft)
  draft.publish = {
    ...draft.publish,
    qaConfirmedHash: 'old-qa',
    qaConfirmedAt: 1,
    exportedHash: 'old-export',
    exportedAt: 2,
  }
  assert.equal(comicContentHash(draft), baseline)

  draft.publish.qaConfirmedHash = baseline
  assert.equal(isQaConfirmed(draft), true)
  draft.publish.exportedHash = baseline
  assert.equal(isExportCurrent(draft), true)

  draft.publish.title = '新标题'
  assert.notEqual(comicContentHash(draft), baseline)
  assert.equal(isQaConfirmed(draft), false)
  assert.equal(isExportCurrent(draft), false)
})

test('remap drops missing project image ids instead of keeping source ids', () => {
  const draft = createDefaultComicDraft()
  draft.pages[0].panels[0].selectedImageId = 'page-image'
  draft.pages[0].panels[0].referenceIds = ['ref-image', 'missing']
  draft.publish.coverImageId = 'cover-image'

  const remapped = remapComicDraftImageIds(draft, (id) => {
    if (id === 'page-image') return 'new-page-image'
    if (id === 'ref-image') return 'new-ref-image'
    if (id === 'cover-image') return 'new-cover-image'
    return null
  })

  assert.equal(remapped.pages[0].panels[0].selectedImageId, 'new-page-image')
  assert.deepEqual(remapped.pages[0].panels[0].referenceIds, ['new-ref-image'])
  assert.equal(remapped.publish.coverImageId, 'new-cover-image')
  assert.equal(draft.pages[0].panels[0].selectedImageId, 'page-image')
})

test('remap 同时处理非活动语言的图片 id', () => {
  const draft = createDefaultComicDraft()
  draft.pages[0].panels[0].selectedImageId = 'zh-page'
  draft.publish.coverImageId = 'zh-cover'

  const en = switchContentLanguage(draft, 'en')
  en.pages[0].panels[0].selectedImageId = 'en-page'
  en.publish.coverImageId = 'en-cover'
  const zh = switchContentLanguage(en, 'zh')

  const remapped = remapComicDraftImageIds(zh, (id) => `new-${id}`)
  assert.equal(remapped.pages[0].panels[0].selectedImageId, 'new-zh-page')
  assert.equal(remapped.publish.coverImageId, 'new-zh-cover')
  assert.equal(remapped.localized.en?.pages[0].panels[0].selectedImageId, 'new-en-page')
  assert.equal(remapped.localized.en?.publish.coverImageId, 'new-en-cover')
  assert.equal(zh.localized.en?.publish.coverImageId, 'en-cover')
})

test('batch targets only count stored selected images and block empty scenes', () => {
  const draft = createDefaultComicDraft()
  assert.deepEqual(
    collectPanelTargets(draft).map((target) => target.slot),
    [0, 1],
  )

  draft.pages[0].panels[0].selectedImageId = 'stored'
  assert.deepEqual(
    collectPanelTargets(draft).map((target) => target.slot),
    [1],
  )

  draft.pages[0].panels[1].selectedImage = 'data:image/png;base64,xx'
  assert.deepEqual(
    collectPanelTargets(draft).map((target) => target.slot),
    [1],
  )
  assert.equal(panelGenerationBlocker(draft.pages[0].panels[1]), '场景为空')
  draft.pages[0].panels[1].scene = '书房'
  assert.equal(panelGenerationBlocker(draft.pages[0].panels[1]), null)
})

test('旧草稿默认中文并保留空的双语快照', () => {
  const draft = sanitizeComicDraft({ version: 3 })
  assert.ok(draft)
  assert.equal(draft.contentLanguage, 'zh')
  assert.deepEqual(draft.localized, {})
})

test('切换语言保存当前内容并载入目标快照', () => {
  const draft = createDefaultComicDraft()
  draft.script.source = '原文'
  draft.publish.title = '中文标题'
  draft.pages[0].panels[0].title = '中文格子'
  draft.pages[0].panels[0].selectedImageId = 'img-cn'

  const en = switchContentLanguage(draft, 'en')
  assert.equal(en.contentLanguage, 'en')
  assert.equal(en.script.source, '原文')
  assert.equal(en.script.brief, null)
  assert.equal(en.publish.title, '')
  assert.equal(en.pages[0].panels[0].title, '')
  assert.ok(en.localized.zh)
  assert.equal(en.localized.zh.publish.title, '中文标题')
  assert.equal(en.localized.zh.pages[0].panels[0].selectedImageId, 'img-cn')

  en.publish.title = 'English title'
  en.pages[0].panels[0].title = 'English panel'
  en.script.brief = {
    claim: 'Claim',
    audience: 'Audience',
    emotion: 'Emotion',
    action: 'Action',
    keywords: ['keyword'],
  }

  const zh = switchContentLanguage(en, 'zh')
  assert.equal(zh.contentLanguage, 'zh')
  assert.equal(zh.publish.title, '中文标题')
  assert.equal(zh.pages[0].panels[0].title, '中文格子')
  assert.equal(zh.script.source, '原文')
  assert.equal(zh.localized.en?.publish.title, 'English title')
  assert.equal(zh.localized.en?.script.brief?.claim, 'Claim')

  const back = switchContentLanguage(zh, 'en')
  assert.equal(back.publish.title, 'English title')
  assert.equal(back.script.brief?.claim, 'Claim')
  assert.equal(back.pages[0].panels[0].title, 'English panel')
})

test('原文在两种语言之间共享', () => {
  const draft = createDefaultComicDraft()
  draft.script.source = '第一版原文'
  const en = switchContentLanguage(draft, 'en')
  en.script.source = '英文侧改了原文'
  const zh = switchContentLanguage(en, 'zh')
  assert.equal(zh.script.source, '英文侧改了原文')
})

test('两种语言的页数不同时互相独立', () => {
  const draft = createDefaultComicDraft()
  draft.pages = [createPageDraft('zh-1'), createPageDraft('zh-2')]

  const en = switchContentLanguage(draft, 'en')
  en.pages = [createPageDraft('en-1')]

  const zh = switchContentLanguage(en, 'zh')
  assert.deepEqual(
    zh.pages.map((page) => page.id),
    ['zh-1', 'zh-2'],
  )

  const back = switchContentLanguage(zh, 'en')
  assert.deepEqual(
    back.pages.map((page) => page.id),
    ['en-1'],
  )
})

test('sanitize 丢弃与当前语言重复的快照', () => {
  const draft = createDefaultComicDraft()
  draft.script.source = '原文'
  const en = switchContentLanguage(draft, 'en')
  const zh = switchContentLanguage(en, 'zh')

  const sanitized = sanitizeComicDraft({
    ...zh,
    localized: { zh: zh.localized.zh, en: zh.localized.en },
  })
  assert.ok(sanitized)
  assert.equal(sanitized.contentLanguage, 'zh')
  assert.equal(sanitized.localized.zh, undefined)
  assert.ok(sanitized.localized.en)
  assert.equal(sanitized.localized.en?.script.source, '原文')
})

test('发布长度限制按语言切换', () => {
  assert.deepEqual(publishLimits('zh'), { title: 20, caption: 1000, tags: 10 })
  assert.deepEqual(publishLimits('en'), { title: 60, caption: 2200, tags: 10 })
})

test('英文草稿保留 60 字符标题，中文草稿仍截到 20', () => {
  const title = 'A'.repeat(50)
  const zh = sanitizeComicDraft({ version: 3, publish: { title }, contentLanguage: 'zh' })
  const en = sanitizeComicDraft({ version: 3, publish: { title }, contentLanguage: 'en' })
  assert.ok(zh)
  assert.ok(en)
  assert.equal(zh.publish.title.length, 20)
  assert.equal(en.publish.title.length, 50)
})

test('英文发布文案检查使用字符上限', () => {
  const publish = {
    title: 'A'.repeat(50),
    caption: 'B'.repeat(1500),
    tags: ['one', 'two', 'three', 'four', 'five'],
    coverImageId: 'cover',
    generatedAt: null,
    qaConfirmedHash: null,
    qaConfirmedAt: null,
    exportedHash: null,
    exportedAt: null,
  }
  assert.equal(publishMetaIssues(publish, 'en').length, 0)
  assert.ok(publishMetaIssues(publish, 'zh').some((issue) => issue.includes('标题超过 20 字')))
})

test('英文项目生图 prompt 使用英文标签', () => {
  const prompt = buildCastPanelPrompt(
    [{ id: 'c1', cardId: null, name: 'Goose', description: 'White goose', referenceIds: [] }],
    'watercolor',
    'a desk',
    {
      caption: 'Hello',
      action: 'sits',
      expression: 'tired',
      negativePrompt: 'extra fingers',
      language: 'en',
    },
  )
  assert.match(prompt, /\[Characters\]/)
  assert.match(prompt, /Panel caption: Hello/)
  assert.match(prompt, /\[Performance\]/)
  assert.match(prompt, /No text, letters/)
  assert.match(prompt, /Avoid: extra fingers/)
  assert.doesNotMatch(prompt, /\[角色\]/)
})

test('按语言组装草稿与更新发布状态', () => {
  const draft = createDefaultComicDraft()
  draft.publish.title = '中文标题'
  const en = switchContentLanguage(draft, 'en')
  en.publish.title = 'English title'
  const zh = switchContentLanguage(en, 'zh')

  const enView = comicDraftForLanguage(zh, 'en')
  assert.ok(enView)
  assert.equal(enView.publish.title, 'English title')
  assert.equal(enView.contentLanguage, 'en')
  assert.equal(comicDraftForLanguage(zh, 'zh')?.publish.title, '中文标题')

  const patched = patchDraftPublish(zh, 'en', { exportedAt: 123 })
  assert.equal(patched.localized.en?.publish.exportedAt, 123)
  assert.equal(patched.publish.exportedAt, null)
  assert.equal(zh.localized.en?.publish.exportedAt, null)
})

test('旧草稿没有分发设置时给空值', () => {
  const draft = sanitizeComicDraft({ version: 3 })
  assert.ok(draft)
  assert.deepEqual(draft.distribution, { persona: '', audience: '', searchTerms: [], interactionPrompt: '' })
})

test('分发设置清洗数量与长度', () => {
  const draft = sanitizeComicDraft({
    version: 3,
    distribution: {
      persona: 'a'.repeat(200),
      audience: 'b'.repeat(300),
      searchTerms: ['1', '2', '3', '4', '5', '6', '7'],
      interactionPrompt: 'c'.repeat(200),
    },
  })
  assert.ok(draft)
  assert.equal(draft.distribution.persona.length, 120)
  assert.equal(draft.distribution.audience.length, 200)
  assert.deepEqual(draft.distribution.searchTerms, ['1', '2', '3', '4', '5'])
  assert.equal(draft.distribution.interactionPrompt.length, 120)
})

test('旧简报没有分发字段时保持兼容', () => {
  const draft = sanitizeComicDraft({
    version: 3,
    script: {
      source: '',
      brief: { claim: 'x', audience: 'y', emotion: 'z', action: 'a', keywords: [] },
    },
  })
  assert.ok(draft)
  assert.equal(draft.script.brief?.distribution, undefined)
})

test('简报保留分发关键词', () => {
  const draft = sanitizeComicDraft({
    version: 3,
    script: {
      source: '',
      brief: {
        claim: 'x',
        audience: 'y',
        emotion: 'z',
        action: 'a',
        keywords: [],
        distribution: {
          audienceKeywords: ['打工人'],
          sceneKeywords: ['周一'],
          categoryKeywords: ['情感漫画'],
          tension: '越努力越焦虑',
          interactionQuestion: '你最近一次想摆烂是什么时候？',
        },
      },
    },
  })
  assert.ok(draft)
  assert.deepEqual(draft.script.brief?.distribution?.audienceKeywords, ['打工人'])
  assert.equal(draft.script.brief?.distribution?.interactionQuestion, '你最近一次想摆烂是什么时候？')
})

test('新项目默认中文马善政，切英文自动用 Kalam', () => {
  const draft = createDefaultComicDraft()
  assert.equal(draft.titleFont.family, 'mashan')

  const en = switchContentLanguage(draft, 'en')
  assert.equal(en.titleFont.family, 'kalam')

  const zh = switchContentLanguage(en, 'zh')
  assert.equal(zh.titleFont.family, 'mashan')
})

test('手动选过的字体切语言时保留', () => {
  const draft = createDefaultComicDraft()
  draft.titleFont = { ...draft.titleFont, family: 'zcool' }

  const en = switchContentLanguage(draft, 'en')
  assert.equal(en.titleFont.family, 'zcool')

  const zh = switchContentLanguage(en, 'zh')
  assert.equal(zh.titleFont.family, 'zcool')
})

test('Kalam 映射、默认值与清洗', () => {
  assert.equal(defaultTitleFontFamily('en'), 'kalam')
  assert.equal(defaultTitleFontFamily('zh'), 'mashan')
  assert.equal(titleFontFamily({ family: 'kalam', customName: null, customFamily: null, customDataUrl: null }), 'Kalam')

  const draft = sanitizeComicDraft({ version: 3, titleFont: { family: 'kalam' } })
  assert.ok(draft)
  assert.equal(draft.titleFont.family, 'kalam')

  const legacy = sanitizeComicDraft({ version: 3 })
  assert.ok(legacy)
  assert.equal(legacy.titleFont.family, 'zcool')
})

test('导出非当前语言时字体跟随目标语言', () => {
  const draft = createDefaultComicDraft()
  const en = switchContentLanguage(draft, 'en')
  en.publish.title = 'English title'
  const zh = switchContentLanguage(en, 'zh')

  assert.equal(zh.titleFont.family, 'mashan')
  assert.equal(comicDraftForLanguage(zh, 'en')?.titleFont.family, 'kalam')
  assert.equal(comicDraftForLanguage(zh, 'zh')?.titleFont.family, 'mashan')
})
