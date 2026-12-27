import assert from 'node:assert/strict'
import test from 'node:test'
import { boxOverlapRatio, dedupeCoverTexts, prepareCoverLayout, validateCoverLayout } from './cover-layout.ts'
import { parseCoverSpec } from './cover-spec.ts'

function denseSpec() {
  return parseCoverSpec({
    aspectRatio: '3:4',
    background: '暖米白纸底',
    style: { artStyle: '粗黑描边扁平手绘' },
    texts: [
      { id: 't-title', text: '标题', role: 'title', box: { x: 0.12, y: 0.03, width: 0.76, height: 0.08 } },
      {
        id: 't-sub',
        text: '副标题',
        role: 'subtitle',
        box: { x: 0.12, y: 0.12, width: 0.76, height: 0.04 },
      },
      { id: 't-series', text: '副标题', role: 'series', box: { x: 0.4, y: 0.03, width: 0.2, height: 0.03 } },
      { id: 't-label', text: '角色名', role: 'label', box: { x: 0.25, y: 0.2, width: 0.08, height: 0.2 } },
    ],
    characters: Array.from({ length: 12 }, (_, index) => ({
      id: `char-${index + 1}`,
      name: `角色${index + 1}`,
      role: `职业${index + 1}`,
      description: '人物',
      pose: '站立',
      props: [],
      mascot: '',
      box: { x: 0.1 + (index % 4) * 0.2, y: 0.2 + Math.floor(index / 4) * 0.15, width: 0.2, height: 0.18 },
    })),
    elements: [],
  })
}

test('prepareCoverLayout keeps only the main title and drops subtitle/series/label', () => {
  const spec = denseSpec()
  const layout = prepareCoverLayout(spec)
  assert.deepEqual(
    layout.spec.texts.map((text) => `${text.role}:${text.text}`),
    ['title:标题'],
  )
  assert.ok(!layout.spec.texts.some((text) => text.role === 'subtitle' || text.role === 'series'))
  const deduped = dedupeCoverTexts(spec.texts)
  assert.equal(deduped.filter((text) => text.role === 'title').length, 1)
  assert.ok(!deduped.some((text) => text.role === 'label'))
})

test('dense cover lays characters into non-overlapping slots and clears layout issues', () => {
  const layout = prepareCoverLayout(denseSpec())
  assert.equal(layout.dense, true)
  assert.equal(layout.slots.length, 12)
  for (let left = 0; left < layout.spec.characters.length; left += 1) {
    for (let right = left + 1; right < layout.spec.characters.length; right += 1) {
      const a = layout.spec.characters[left]
      const b = layout.spec.characters[right]
      assert.ok(a && b)
      assert.ok(boxOverlapRatio(a.box, b.box) <= 0.02)
    }
  }
  assert.deepEqual(layout.issues, [])
  assert.deepEqual(validateCoverLayout(layout), [])
})

test('single-character cover keeps only the title and clears layout issues', () => {
  const spec = parseCoverSpec({
    style: { artStyle: '粗黑描边扁平手绘' },
    texts: [
      { id: 't1', text: '标题', role: 'title', box: { x: 0.2, y: 0.03, width: 0.6, height: 0.08 } },
      { id: 't2', text: '副标题', role: 'subtitle', box: { x: 0.2, y: 0.03, width: 0.6, height: 0.04 } },
    ],
    characters: [
      {
        id: 'c1',
        name: '主角',
        role: '主角',
        description: '人物',
        pose: '站立',
        props: [],
        mascot: '',
        box: { x: 0.25, y: 0.25, width: 0.5, height: 0.6 },
      },
    ],
  })
  const layout = prepareCoverLayout(spec)
  assert.equal(layout.dense, false)
  const title = layout.spec.texts.find((item) => item.role === 'title')
  assert.ok(title)
  assert.equal(layout.spec.texts.length, 1)
  assert.ok(!layout.spec.texts.some((item) => item.role === 'subtitle'))
  assert.ok(boxOverlapRatio(title.box, layout.spec.characters[0].box) <= 0.12)
  assert.deepEqual(layout.issues, [])
})
