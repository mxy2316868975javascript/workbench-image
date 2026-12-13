import assert from 'node:assert/strict'
import test from 'node:test'
import { buildNoteContent, segmentsToCopy } from './noteContent.ts'

const note = {
  url: 'https://example.com/note',
  title: '幼儿园预防冬季传染病班本课件',
  desc: '#',
  author: '橘子商店',
  tags: ['幼儿园PPT课件', '幼师课件'],
  images: ['data:image/png;base64,aa'],
}

const image = {
  id: 'note-image-1',
  index: 0,
  dataUrl: note.images[0],
  role: 'slide',
  textBlocks: [
    { type: 'title', text: '冬季常见传染病' },
    { type: 'bullet', text: '流感：高热、咳嗽、乏力' },
  ],
  description: '教室投影上的幻灯片',
  characters: [],
  style: '清爽课件风',
  props: [],
  confidence: 0.92,
}

const draft = {
  contentType: 'courseware',
  segments: [
    { text: '冬季常见传染病', source: 'ocr', imageIndexes: [0], kind: 'title' },
    { text: '流感：高热、咳嗽、乏力', source: 'ocr', imageIndexes: [0], kind: 'bullet' },
  ],
  sections: [{ title: '常见传染病', segmentIndexes: [0, 1], imageIndexes: [0] }],
  keyPoints: ['流感症状和传播途径'],
  quotes: ['流感：高热、咳嗽、乏力'],
  characters: [],
  delivery: { recommended: 'outline', estimatedPages: 1 },
}

test('builds a courseware content package from OCR segments', () => {
  const content = buildNoteContent(note, [image], draft)
  assert.equal(content.caption.isEmpty, true)
  assert.equal(content.structure.contentType, 'courseware')
  assert.equal(content.segments.length, 2)
  assert.equal(content.segments[0].originalText, '冬季常见传染病')
  assert.equal(content.structure.sections[0]?.title, '常见传染病')
  assert.equal(content.quality.usable, true)
  assert.equal(content.quality.ocrCoverage, 1)
})

test('empty caption without OCR is unusable', () => {
  const content = buildNoteContent(note, [])
  assert.equal(content.quality.usable, false)
  assert.ok(content.quality.warnings.some((warning) => warning.includes('图片')))
})

test('merges detected characters and reference images', () => {
  const withCharacter = {
    ...image,
    characters: [
      {
        name: '小禾',
        role: 'protagonist',
        appearance: '蓝色外套，马尾',
        referenceIndexes: [0],
      },
    ],
  }
  const content = buildNoteContent(note, [withCharacter], draft)
  assert.equal(content.characters[0]?.name, '小禾')
  assert.deepEqual(content.characters[0]?.referenceImageIds, ['note-image-1'])
})

test('copy joins only selected segments', () => {
  const content = buildNoteContent(note, [image], draft)
  content.segments[1].selected = false
  assert.equal(segmentsToCopy(content), '冬季常见传染病')
})

test('courseware fallback groups OCR blocks by slide', () => {
  const second = {
    ...image,
    id: 'note-image-2',
    index: 1,
    textBlocks: [
      { type: 'title', text: '预防措施' },
      { type: 'bullet', text: '勤洗手' },
      { type: 'bullet', text: '戴口罩' },
      { type: 'bullet', text: '多运动' },
    ],
  }
  const content = buildNoteContent({ ...note, images: [...note.images, 'data:image/png;base64,bb'] }, [image, second])
  assert.equal(content.structure.contentType, 'courseware')
  assert.equal(content.structure.sections.length, 2)
  assert.equal(content.structure.sections[0]?.title, '冬季常见传染病')
  assert.ok(content.segments.length <= 6)
  assert.ok(content.quality.usable)
})
