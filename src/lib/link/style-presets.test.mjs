import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_LINK_STYLE_NOTE, LINK_STYLE_PRESETS, stylePresetOf } from './style-presets.ts'

test('style presets have unique ids, non-empty labels and bounded style notes', () => {
  const ids = new Set()
  for (const preset of LINK_STYLE_PRESETS) {
    assert.ok(preset.id)
    assert.ok(preset.label)
    assert.ok(preset.styleNote)
    assert.ok(Array.from(preset.styleNote).length <= 200)
    assert.equal(ids.has(preset.id), false)
    ids.add(preset.id)
  }
  assert.ok(LINK_STYLE_PRESETS.length >= 5)
  assert.equal(LINK_STYLE_PRESETS[0]?.styleNote, DEFAULT_LINK_STYLE_NOTE)
})

test('stylePresetOf highlights presets and treats empty note as default', () => {
  assert.equal(stylePresetOf('')?.id, 'illustration')
  assert.equal(stylePresetOf('   ')?.id, 'illustration')
  assert.equal(stylePresetOf(DEFAULT_LINK_STYLE_NOTE)?.id, 'illustration')
  const manga = LINK_STYLE_PRESETS.find((preset) => preset.id === 'manga')
  assert.ok(manga)
  assert.equal(stylePresetOf(` ${manga.styleNote} `)?.id, 'manga')
  assert.equal(stylePresetOf('自定义写实风格'), null)
})

test('style presets include explicit style negatives', () => {
  for (const preset of LINK_STYLE_PRESETS) {
    assert.match(preset.styleNote, /不要/)
  }
  const manga = stylePresetOf('') && LINK_STYLE_PRESETS.find((preset) => preset.id === 'manga')
  assert.ok(manga)
  assert.match(manga.styleNote, /日系黑白漫画/)
  assert.match(manga.styleNote, /不要水彩晕染/)
  assert.match(manga.styleNote, /不要儿童绘本/)
})
