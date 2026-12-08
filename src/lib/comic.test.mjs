import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCastPanelPrompt, pagesFromStoryboard, sanitizeComicDraft } from './comic.ts'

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
  })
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
