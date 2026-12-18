import assert from 'node:assert/strict'
import test from 'node:test'
import { assertTranslationComplete, parseTranslation } from './translate-parse.ts'

test('parses a plain JSON translation', () => {
  const raw = JSON.stringify({
    title: 'A pun, a punchline',
    paragraphs: [
      { id: 's1', text: 'First paragraph' },
      { id: 's2', text: 'Second paragraph' },
    ],
    tags: ['pun', 'homophone'],
    summary: 'A note about homophone jokes.',
    insights: ['The images are the riddle'],
    imageLines: { 0: ['chicken cannot be wet', 'homophone'] },
    imageIllustrations: { 0: 'A chicken in the rain' },
  })
  const result = parseTranslation(raw, [0, 1])
  assert.equal(result.title, 'A pun, a punchline')
  assert.deepEqual(result.paragraphs, [
    { id: 's1', text: 'First paragraph' },
    { id: 's2', text: 'Second paragraph' },
  ])
  assert.deepEqual(result.tags, ['pun', 'homophone'])
  assert.deepEqual(result.insights, ['The images are the riddle'])
  assert.deepEqual(result.imageLines, { 0: ['chicken cannot be wet', 'homophone'], 1: [] })
  assert.deepEqual(result.imageIllustrations, { 0: 'A chicken in the rain' })
})

test('accepts fenced JSON and fills missing image indexes', () => {
  const raw = ['```json', JSON.stringify({ title: 'Title', imageLines: { 2: ['line'] } }), '```'].join('\n')
  const result = parseTranslation(raw, [0, 2, 3])
  assert.equal(result.title, 'Title')
  assert.deepEqual(result.paragraphs, [])
  assert.deepEqual(result.imageLines, { 0: [], 2: ['line'], 3: [] })
})

test('drops empty paragraph text and invalid lines', () => {
  const raw = JSON.stringify({
    title: 'Title',
    paragraphs: [
      { id: 's1', text: '   ' },
      { id: '', text: 'kept' },
      { id: 's2', text: '  kept  ' },
    ],
    imageLines: { 0: ['ok', '  ', 42, '  trimmed  '] },
  })
  const result = parseTranslation(raw, [0])
  assert.deepEqual(result.paragraphs, [{ id: 's2', text: 'kept' }])
  assert.deepEqual(result.imageLines[0], ['ok', 'trimmed'])
})

test('throws when the title is missing', () => {
  assert.throws(() => parseTranslation(JSON.stringify({ paragraphs: [] }), []), /翻译结果缺少标题/)
})

test('rejects an english title over 20 characters and limits tags to 10', () => {
  assert.throws(
    () => parseTranslation(JSON.stringify({ title: 'A generation, a punchline' }), []),
    /英文标题超过 20 字/,
  )
  const parsed = parseTranslation(
    JSON.stringify({
      title: 'Title',
      tags: Array.from({ length: 12 }, (_, index) => `tag${index}`),
    }),
    [],
  )
  assert.equal(parsed.tags.length, 10)
})

test('strips hashtags from translated title and paragraphs into tags', () => {
  const parsed = parseTranslation(
    JSON.stringify({
      title: 'Title #ready',
      paragraphs: [
        { id: 's1', text: 'Body #knowledge' },
        { id: 's2', text: 'Second paragraph' },
      ],
      tags: ['#ready', 'tips'],
    }),
    [],
  )
  assert.equal(parsed.title, 'Title')
  assert.deepEqual(parsed.paragraphs[0], { id: 's1', text: 'Body' })
  assert.deepEqual(parsed.tags, ['ready', 'tips', 'knowledge'])
})

test('accepts a complete translation', () => {
  const translation = parseTranslation(
    JSON.stringify({
      title: 'Title',
      paragraphs: [
        { id: 's1', text: 'one' },
        { id: 's2', text: 'two' },
      ],
      imageLines: { 0: ['line'] },
    }),
    [0],
  )
  assert.doesNotThrow(() =>
    assertTranslationComplete(translation, { paragraphIds: ['s1', 's2'], lineCounts: { 0: 1 } }),
  )
})

test('rejects translations that miss paragraphs or whole image lines', () => {
  const translation = parseTranslation(
    JSON.stringify({ title: 'Title', paragraphs: [{ id: 's1', text: 'one' }], imageLines: { 0: [] } }),
    [0],
  )
  assert.throws(
    () => assertTranslationComplete(translation, { paragraphIds: ['s1', 's2'], lineCounts: { 0: 1 } }),
    /缺少 1 段正文/,
  )
  assert.throws(
    () => assertTranslationComplete(translation, { paragraphIds: ['s1'], lineCounts: { 0: 3 } }),
    /与第 1 张图的文字行数不一致/,
  )
  assert.doesNotThrow(() => assertTranslationComplete(translation, { paragraphIds: ['s1'], lineCounts: { 0: 0 } }))
})

test('rejects merged or split image lines', () => {
  const translation = parseTranslation(JSON.stringify({ title: 'Title', imageLines: { 0: ['merged line'] } }), [0])
  assert.throws(() => assertTranslationComplete(translation, { paragraphIds: [], lineCounts: { 0: 2 } }), /行数不一致/)
})

test('requires an english illustration when the source plan has one', () => {
  const complete = parseTranslation(
    JSON.stringify({ title: 'Title', imageIllustrations: { 0: 'A chicken in the rain' } }),
    [0],
  )
  assert.doesNotThrow(() =>
    assertTranslationComplete(complete, {
      paragraphIds: [],
      lineCounts: { 0: 0 },
      illustrationIndexes: [0],
    }),
  )

  const missing = parseTranslation(JSON.stringify({ title: 'Title' }), [0])
  assert.throws(
    () =>
      assertTranslationComplete(missing, {
        paragraphIds: [],
        lineCounts: { 0: 0 },
        illustrationIndexes: [0],
      }),
    /画面描述/,
  )
})
