import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildNailApplyGuideLayout,
  buildNailBrandCardLayout,
  buildNailSizeGuideLayout,
  buildNailSpecCardLayout,
} from './layout.ts'

const within = (rect, width, height) =>
  rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width && rect.y + rect.height <= height

test('size guide layout fits 5 rows and product inside 1080 square', () => {
  const layout = buildNailSizeGuideLayout({
    width: 1080,
    height: 1080,
    title: 'SIZE & SHAPE GUIDE',
    subtitle: 'Brand · SKU',
    meta: [
      { label: 'SHAPE', value: '杏仁' },
      { label: 'LENGTH', value: '中长' },
      { label: 'SIZE', value: 'S' },
    ],
    rows: ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((label, index) => ({
      label,
      value: String(15 - index),
    })),
    footer: 'Measure your nails',
  })
  assert.equal(layout.rows.length, 5)
  assert.ok(within(layout.product, layout.width, layout.height))
  for (const row of layout.rows) {
    assert.ok(within(row, layout.width, layout.height))
    assert.ok(row.y + row.height <= layout.footer.y)
  }
  const last = layout.rows.at(-1)
  assert.ok(last && last.y > layout.rows[0].y)
})

test('apply guide layout places four steps in two columns above footer', () => {
  const layout = buildNailApplyGuideLayout({
    width: 1080,
    height: 1080,
    title: 'HOW TO APPLY',
    subtitle: '4 easy steps',
    steps: [1, 2, 3, 4].map((number) => ({ title: `Step ${number}`, body: 'Do the thing' })),
    footer: 'Tip',
  })
  assert.equal(layout.steps.length, 4)
  assert.ok(layout.steps[0].x < layout.steps[1].x)
  assert.ok(layout.steps[0].y < layout.steps[2].y)
  for (const step of layout.steps) {
    assert.ok(within(step, layout.width, layout.height))
    assert.ok(step.y + step.height <= layout.footer.y)
  }
})

test('spec card layout keeps product, rows, notes and footer ordered', () => {
  const layout = buildNailSpecCardLayout({
    width: 1080,
    height: 1350,
    title: 'CUSTOM NAIL SPEC',
    subtitle: 'Brand · SKU',
    rows: ['Shape', 'Length', 'Size', 'Palette', 'Style', 'Decor'].map((label) => ({
      label,
      value: 'value',
    })),
    notes: 'Notes',
    footer: 'Confirm before production',
  })
  assert.equal(layout.rows.length, 6)
  assert.ok(layout.product.y + layout.product.height <= layout.rows[0].y)
  assert.ok(layout.rows.at(-1).y + layout.rows.at(-1).height <= layout.notes.y)
  assert.ok(layout.notes.y + layout.notes.height <= layout.footer.y)
})

test('brand card layout keeps product between tagline and footer', () => {
  const layout = buildNailBrandCardLayout({
    width: 1080,
    height: 1080,
    brand: 'Momo Nails',
    tagline: 'Handmade press-on nails',
    footer: 'Thank you',
  })
  assert.ok(layout.product.y >= layout.tagline.y + layout.tagline.height)
  assert.ok(layout.product.y + layout.product.height <= layout.footer.y)
  assert.ok(within(layout.product, layout.width, layout.height))
})
