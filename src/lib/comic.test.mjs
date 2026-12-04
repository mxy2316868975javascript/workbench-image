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
  assert.equal(draft.version, 2)
  assert.equal(draft.style, '水彩')
  assert.equal(draft.cast.length, 1)
  assert.equal(draft.cast[0].description, '白鹅')
  assert.equal(draft.imageOptions.consistency.mode, 'auto-retry')
  assert.equal(draft.pages[0].panels[0].selectedImageId, 'img-1')
  assert.equal(draft.pages[0].panels[1].selectedImageId, null)
  assert.deepEqual(draft.pages[0].panels[0].referenceIds, [])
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
