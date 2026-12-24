import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_LINK_STYLE_NOTE,
  isVintageScienceStyle,
  LINK_STYLE_PRESETS,
  stylePresetOf,
  VINTAGE_SCIENCE_STYLE_NOTE,
} from './style-presets.ts'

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
  assert.match(DEFAULT_LINK_STYLE_NOTE, /轻微纸纹质感/)
})

test('stylePresetOf highlights presets and treats empty note as default', () => {
  assert.equal(stylePresetOf('')?.id, 'illustration')
  assert.equal(stylePresetOf('   ')?.id, 'illustration')
  assert.equal(stylePresetOf(DEFAULT_LINK_STYLE_NOTE)?.id, 'illustration')
  const manga = LINK_STYLE_PRESETS.find((preset) => preset.id === 'manga')
  assert.ok(manga)
  assert.equal(stylePresetOf(` ${manga.styleNote} `)?.id, 'manga')
  assert.equal(stylePresetOf(VINTAGE_SCIENCE_STYLE_NOTE)?.id, 'vintage-science')
  assert.equal(isVintageScienceStyle(VINTAGE_SCIENCE_STYLE_NOTE), true)
  assert.equal(isVintageScienceStyle(` ${VINTAGE_SCIENCE_STYLE_NOTE} `), true)
  assert.equal(isVintageScienceStyle(DEFAULT_LINK_STYLE_NOTE), false)
  assert.equal(isVintageScienceStyle('自定义写实风格'), false)
  assert.equal(stylePresetOf('自定义写实风格'), null)
})

test('vintage science preset describes paper texture and colored-pencil line-art style', () => {
  const preset = LINK_STYLE_PRESETS.find((item) => item.id === 'vintage-science')
  assert.ok(preset)
  assert.equal(preset.label, '复古科普手绘')
  assert.match(preset.styleNote, /轻微纸纤维纹理/)
  assert.ok(!preset.styleNote.includes('旧纸底'))
  assert.match(preset.styleNote, /彩铅与淡彩平涂/)
  assert.match(preset.styleNote, /清晰深色墨线描边/)
  assert.match(preset.styleNote, /不要水彩晕染/)
  assert.match(preset.styleNote, /不要写实照片/)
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
