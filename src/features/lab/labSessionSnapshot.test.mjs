import assert from 'node:assert/strict'
import test from 'node:test'
import { createDefaultComicDraft } from '../../lib/comic.ts'
import { buildNoteContent } from '../../lib/noteContent.ts'
import { decodeLabSession, encodeLabSession, LAB_SESSION_VERSION } from './labSessionSnapshot.ts'
import { createLabFlow, labFlowReducer } from './workflow/model.ts'

const DATA_URL_A = 'data:image/png;base64,AAAA'
const DATA_URL_B = 'data:image/png;base64,BBBB'

function note() {
  return {
    url: 'https://www.xiaohongshu.com/explore/test',
    title: '测试笔记',
    desc: '第一句文案。第二句文案。',
    author: '作者',
    tags: ['测试'],
    images: [DATA_URL_A, DATA_URL_B],
  }
}

function visionImage(index, dataUrl) {
  return {
    id: `note-image-${index + 1}`,
    index,
    dataUrl,
    role: 'photo',
    textBlocks: [{ type: 'paragraph', text: `第 ${index + 1} 张图的文字` }],
    description: `第 ${index + 1} 张图`,
    characters: [],
    style: '水彩',
    props: [],
    confidence: 0.9,
  }
}

function flowWithInterruptedVision() {
  let flow = labFlowReducer(createLabFlow(), { type: 'node/start', node: 'vision', at: 10 })
  flow = labFlowReducer(flow, { type: 'substep/start', node: 'vision', substep: 'recognize', at: 11 })
  flow = labFlowReducer(flow, {
    type: 'substep/progress',
    node: 'vision',
    substep: 'recognize',
    done: 1,
    total: 2,
    detail: '1/2 张',
  })
  return flow
}

function baseState(overrides = {}) {
  return {
    link: '',
    note: null,
    vision: null,
    content: null,
    selectedCardId: null,
    selectedCandidateId: null,
    characterSkipped: false,
    characterDirty: false,
    delivery: 'verbatim',
    styleOverride: '',
    negativeOverride: '',
    manualCopy: '',
    manualSource: false,
    warnings: [],
    storyboard: null,
    project: null,
    savedReferences: 0,
    referenceFailures: 0,
    flow: createLabFlow(),
    ...overrides,
  }
}

test('empty lab state is not persisted', () => {
  const encoded = encodeLabSession(baseState())
  assert.equal(encoded.hasData, false)
  assert.equal(encoded.images.length, 0)
})

test('flow-only state cannot resurrect a session after reset', () => {
  const encoded = encodeLabSession(baseState({ flow: flowWithInterruptedVision() }))
  assert.equal(encoded.hasData, false)
})

test('character choice or explicit skip survives restore', () => {
  const currentNote = note()
  const image = visionImage(0, DATA_URL_A)
  image.characters = [{ name: '阿岚', role: 'protagonist', appearance: '黑色短发', referenceIndexes: [0] }]
  const vision = { images: [image], warnings: [] }
  const content = buildNoteContent(currentNote, vision.images)
  assert.ok(content.characters.length > 0)

  const encoded = encodeLabSession(
    baseState({
      note: currentNote,
      vision,
      content,
      selectedCandidateId: content.characters[0].id,
    }),
  )
  const decoded = decodeLabSession({
    schemaVersion: LAB_SESSION_VERSION,
    updatedAt: Date.now(),
    snapshot: encoded.snapshot,
    images: encoded.images,
  })
  assert.ok(decoded)
  assert.equal(decoded.patch.selectedCandidateId, content.characters[0].id)

  const skipped = encodeLabSession(
    baseState({
      note: currentNote,
      vision,
      content,
      characterSkipped: true,
      selectedCandidateId: null,
    }),
  )
  const skippedDecoded = decodeLabSession({
    schemaVersion: LAB_SESSION_VERSION,
    updatedAt: Date.now(),
    snapshot: skipped.snapshot,
    images: skipped.images,
  })
  assert.ok(skippedDecoded)
  assert.equal(skippedDecoded.patch.selectedCandidateId, null)
})

test('session round-trip keeps one image payload and rehydrates note/vision/content', () => {
  const currentNote = note()
  const vision = {
    images: [visionImage(0, DATA_URL_A), visionImage(1, DATA_URL_B)],
    warnings: ['第 2 张图有轻微遮挡'],
  }
  const content = buildNoteContent(currentNote, vision.images)
  const state = baseState({
    link: currentNote.url,
    note: currentNote,
    vision,
    content,
    delivery: 'verbatim',
    warnings: ['解析提示'],
    flow: flowWithInterruptedVision(),
  })

  const encoded = encodeLabSession(state)
  assert.equal(encoded.hasData, true)
  assert.equal(encoded.images.length, 2)
  assert.equal(encoded.snapshot.note.imageCount, 2)
  assert.equal(encoded.snapshot.vision.images.length, 2)
  assert.equal(encoded.snapshot.content.images.length, 2)

  const serialized = JSON.stringify(encoded.snapshot)
  assert.equal(serialized.includes(DATA_URL_A), false)
  assert.equal(serialized.includes(DATA_URL_B), false)
  assert.equal(serialized.includes('data:image/'), false)

  const decoded = decodeLabSession({
    schemaVersion: LAB_SESSION_VERSION,
    updatedAt: Date.now(),
    snapshot: encoded.snapshot,
    images: encoded.images,
  })
  assert.ok(decoded)
  assert.deepEqual(decoded.patch.note.images, [DATA_URL_A, DATA_URL_B])
  assert.deepEqual(
    decoded.patch.vision.images.map((image) => image.dataUrl),
    [DATA_URL_A, DATA_URL_B],
  )
  assert.deepEqual(
    decoded.patch.content.images.map((image) => image.dataUrl),
    [DATA_URL_A, DATA_URL_B],
  )
  assert.equal(decoded.patch.content.quality.chars > 0, true)
  assert.equal(decoded.patch.note.title, currentNote.title)
  assert.equal(decoded.patch.selectedCandidateId, null)
  assert.match(decoded.patch.notice, /已恢复上次创作/)
  assert.equal(decoded.patch.flow.active, null)
  assert.equal(decoded.patch.flow.nodes.vision.status, 'error')
  assert.equal(
    decoded.patch.flow.nodes.vision.substeps.find((substep) => substep.id === 'recognize')?.status,
    'canceled',
  )
  assert.equal(decoded.patch.flow.nodes.vision.substeps.find((substep) => substep.id === 'recognize')?.done, 1)
  assert.equal(decoded.patch.flow.selected, 'vision')
})

test('interrupted flow does not pretend success and preserves completed nodes', () => {
  const state = baseState({
    link: 'https://xhslink.cn/abc',
    flow: flowWithInterruptedVision(),
  })
  const encoded = encodeLabSession(state)
  const decoded = decodeLabSession({
    schemaVersion: LAB_SESSION_VERSION,
    updatedAt: Date.now(),
    snapshot: encoded.snapshot,
    images: [],
  })
  assert.ok(decoded)
  assert.equal(decoded.patch.flow.nodes.vision.status, 'error')
  assert.match(decoded.patch.flow.nodes.vision.error, /刷新中断/)
  assert.equal(decoded.patch.flow.active, null)
  assert.match(decoded.patch.notice, /上次运行被刷新中断/)
})

test('storyboard snapshot drops legacy inline data fields', () => {
  const draft = createDefaultComicDraft()
  draft.character.referenceDataUrl = 'data:image/png;base64,LEGACY'
  draft.titleFont = {
    family: 'custom',
    customName: '测试字体',
    customFamily: 'test-font',
    customDataUrl: 'data:font/ttf;base64,LEGACY',
  }
  draft.pages[0].panels[0].selectedImage = 'data:image/png;base64,LEGACY'
  const storyboard = {
    plan: {
      source: '原文',
      concept: { title: '标题', theme: '主题', emotion: '共鸣', audience: '读者', hook: '钩子', ending: '结尾' },
      visual: {
        characterName: '主角',
        characterDescription: '描述',
        style: '水彩',
        palette: '暖色',
        props: [],
        atmosphere: '安静',
        negativePrompt: '',
      },
      pages: [
        {
          id: 'page-1',
          title: '第一页',
          goal: '目标',
          panels: [
            { sourceText: '一', scene: '场景一', cast: '主角', shot: '中景', composition: '居中' },
            { sourceText: '二', scene: '场景二', cast: '主角', shot: '近景', composition: '留白' },
          ],
        },
      ],
    },
    draft,
    pages: 1,
    panels: 2,
  }
  const encoded = encodeLabSession(baseState({ storyboard }))
  assert.equal(encoded.hasData, true)
  assert.equal(JSON.stringify(encoded.snapshot).includes('data:'), false)
  assert.equal(encoded.snapshot.storyboard.draft.character.referenceDataUrl, null)
  assert.equal(encoded.snapshot.storyboard.draft.titleFont.customDataUrl, null)
  assert.equal(encoded.snapshot.storyboard.draft.pages[0].panels[0].selectedImage, null)
})

test('schema version mismatch or corrupt snapshot returns null', () => {
  const encoded = encodeLabSession(baseState({ link: 'https://xhslink.cn/abc' }))
  assert.equal(
    decodeLabSession({
      schemaVersion: LAB_SESSION_VERSION + 1,
      updatedAt: Date.now(),
      snapshot: encoded.snapshot,
      images: [],
    }),
    null,
  )
  assert.equal(
    decodeLabSession({ schemaVersion: LAB_SESSION_VERSION, updatedAt: 0, snapshot: { version: 1 }, images: [] }),
    null,
  )
})
