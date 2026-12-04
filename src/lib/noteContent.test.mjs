import assert from 'node:assert/strict'
import test from 'node:test'
import { buildNoteContent, groupContentPages, segmentsToCopy } from './noteContent.ts'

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

test('groups outline pages by selected segments and section titles', () => {
  const content = buildNoteContent(note, [image], draft)
  const pages = groupContentPages(content, 'outline')
  assert.equal(pages.length, 1)
  assert.equal(pages[0]?.title, '常见传染病')
  assert.deepEqual(
    pages[0]?.units.map((unit) => unit.text),
    ['冬季常见传染病', '流感：高热、咳嗽、乏力'],
  )
})

test('summary uses key points as page units', () => {
  const content = buildNoteContent(note, [image], draft)
  const pages = groupContentPages(content, 'summary')
  assert.equal(pages.length, 1)
  assert.equal(pages[0]?.units[0]?.text, '流感症状和传播途径')
  assert.equal(pages[0]?.units[0]?.segmentId, null)
})

test('odd unit counts merge into the previous panel instead of leaving a blank slot', () => {
  for (const count of [2, 3, 5, 23]) {
    const text = Array.from({ length: count }, (_, index) => `第${index + 1}句。`).join('')
    const content = buildNoteContent(
      { url: '', title: `奇数测试${count}`, desc: text, author: '', tags: [], images: [] },
      [],
    )
    const pages = groupContentPages(content, 'verbatim')
    assert.ok(pages.length > 0, `${count} 段应至少生成一页`)
    assert.ok(
      pages.every((page) => page.units.length === 2),
      `${count} 段不能让任何一页只剩一个格子`,
    )
    const joined = pages.flatMap((page) => page.units.map((unit) => unit.text)).join('\n')
    for (let index = 1; index <= count; index += 1) {
      assert.ok(joined.includes(`第${index}句。`), `${count} 段中的第 ${index} 句不能丢`)
    }
  }
})

test('one unit still produces one page so the caller can block generation explicitly', () => {
  const content = buildNoteContent(
    { url: '', title: '单段', desc: '只有一句话。', author: '', tags: [], images: [] },
    [],
  )
  const pages = groupContentPages(content, 'verbatim')
  assert.equal(pages.length, 1)
  assert.equal(pages[0]?.units.length, 1)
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
