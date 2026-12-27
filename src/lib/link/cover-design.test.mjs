import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCoverDesign,
  COVER_DESIGN_TOKENS,
  resolveCoverGenerationSpec,
  validateCoverDesign,
} from './cover-design.ts'
import { boxOverlapRatio } from './cover-layout.ts'
import { parseCoverSpec } from './cover-spec.ts'

function makeSpec(characterCount, overrides = {}) {
  return parseCoverSpec({
    aspectRatio: '3:4',
    background: '暖米白纸底，多职业场景拼贴',
    style: { artStyle: '粗黑描边扁平手绘', palette: ['暖米白', '朱红', '墨黑'] },
    texts: [
      {
        id: 't-title',
        text: '行内人不会\n明说的64件事',
        role: 'title',
        box: { x: 0.1, y: 0.03, width: 0.8, height: 0.13 },
      },
      {
        id: 't-sub',
        text: '内行看门道 外行看热闹',
        role: 'subtitle',
        box: { x: 0.15, y: 0.17, width: 0.7, height: 0.04 },
      },
      { id: 't-label', text: '厨师', role: 'label', box: { x: 0.05, y: 0.4, width: 0.1, height: 0.15 } },
    ],
    characters: Array.from({ length: characterCount }, (_, index) => ({
      id: `char-${index + 1}`,
      name: `人物${index + 1}`,
      role: `职业${index + 1}`,
      description: '白色制服与工作道具',
      pose: '工作',
      props: ['道具'],
      mascot: '',
      box: { x: 0.05 + (index % 3) * 0.31, y: 0.32 + Math.floor(index / 3) * 0.27, width: 0.26, height: 0.25 },
    })),
    elements: [],
    ...overrides,
  })
}

test('design tokens and title typography follow cover style and drop subtitle', () => {
  assert.equal(COVER_DESIGN_TOKENS.paper, '#F7F1E6')
  const design = buildCoverDesign(makeSpec(2))
  assert.equal(design.title, '行内人不会\n明说的64件事')
  assert.ok(design.titleBox.height >= 0.14)
  const title = design.texts.find((item) => item.role === 'title')
  assert.equal(title?.fontStyle, 'kai')
  assert.equal(title?.weight, 'bold')
  assert.equal(title?.color, COVER_DESIGN_TOKENS.ink)
  assert.equal(design.texts.length, 1)
  assert.ok(!design.texts.some((item) => item.role === 'subtitle'))
})

test('template selection uses hero/feature/preserve without any radial branch', () => {
  assert.equal(buildCoverDesign(makeSpec(1)).template, 'hero')
  assert.equal(buildCoverDesign(makeSpec(4)).template, 'feature')
  assert.equal(buildCoverDesign(makeSpec(6)).template, 'preserve')
  const design = buildCoverDesign(makeSpec(6))
  assert.equal('radial' in design, false)
})

test('label texts are dropped and dense covers preserve original character positions', () => {
  const spec = makeSpec(6)
  assert.ok(!spec.texts.some((item) => item.role === 'label'))
  const design = buildCoverDesign(spec)
  assert.equal(design.template, 'preserve')
  assert.ok(!design.texts.some((item) => item.role === 'label' || item.fontStyle === 'symbol'))
  assert.equal(design.modules[0]?.artBox.x, 0.05)
  assert.equal(design.modules[1]?.artBox.x, 0.36)
  assert.deepEqual(validateCoverDesign(design), [])
})

test('resolveCoverGenerationSpec fixes overlapping hero/feature layouts before validation', () => {
  const overlapping = makeSpec(4, {
    characters: Array.from({ length: 4 }, (_, index) => ({
      id: `char-${index + 1}`,
      name: `人物${index + 1}`,
      role: '职业',
      description: '白色制服',
      pose: '工作',
      props: [],
      mascot: '',
      box: { x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
    })),
  })
  const resolved = resolveCoverGenerationSpec(overlapping)
  assert.deepEqual(resolved.issues, [])
  for (let left = 0; left < resolved.spec.characters.length; left += 1) {
    for (let right = left + 1; right < resolved.spec.characters.length; right += 1) {
      assert.ok(boxOverlapRatio(resolved.spec.characters[left].box, resolved.spec.characters[right].box) <= 0.02)
    }
  }
})

test('resolveCoverGenerationSpec rejects covers with no characters and keeps preserve layout', () => {
  assert.ok(resolveCoverGenerationSpec(makeSpec(0)).issues.includes('封面没有人物模块'))
  const preserve = makeSpec(6)
  const resolved = resolveCoverGenerationSpec(preserve)
  assert.deepEqual(resolved.issues, [])
  assert.deepEqual(resolved.spec, buildCoverDesign(preserve).spec)
})
