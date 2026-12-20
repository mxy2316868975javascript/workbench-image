import assert from 'node:assert/strict'
import test from 'node:test'
import {
  coverStructureOf,
  formatStructureLock,
  isCardStructure,
  isQuoteCardStructure,
  parsePageContent,
  validateCardStructure,
} from './page-structure.ts'
import { sampleVersionOf } from './version.ts'

const structure = {
  layout: '上下两格',
  panelCount: 2,
  panels: [
    { position: '上格', content: '水豚在草地左侧，小鸡在右侧' },
    { position: '下格', content: '水豚正面坐着，小鸡在右侧' },
  ],
  textPlacement: '文字位于每格顶部',
}

const config = {
  styleNote: '',
  useReference: false,
  coverUseReference: true,
  size: '1024x1536',
  signature: '@嗨 momo',
}

test('parses slot text lines and derives panel indexes in code', () => {
  const parsed = parsePageContent({
    structure,
    textLines: [
      { panel: 1, text: '下格先说' },
      { panel: 0, text: '上格第一行' },
      { panel: 0, text: '上格第二行' },
    ],
  })
  assert.equal(parsed.repaired, false)
  assert.deepEqual(parsed.textLines, ['下格先说', '上格第一行', '上格第二行'])
  assert.deepEqual(parsed.structure.panels[0]?.textLineIndexes, [1, 2])
  assert.deepEqual(parsed.structure.panels[1]?.textLineIndexes, [0])
})

test('slot format clamps invalid panel indexes instead of failing the plan', () => {
  const parsed = parsePageContent({
    structure,
    textLines: [{ panel: 5, text: '上界被夹到下格' }, { text: '没写分格落到上格' }],
  })
  assert.equal(parsed.repaired, true)
  assert.deepEqual(parsed.textLines, ['上界被夹到下格', '没写分格落到上格'])
  assert.deepEqual(parsed.structure.panels[0]?.textLineIndexes, [1])
  assert.deepEqual(parsed.structure.panels[1]?.textLineIndexes, [0])
})

test('legacy lines remap indexes after author stripping', () => {
  const parsed = parsePageContent(
    {
      structure: {
        ...structure,
        panels: [
          { position: '上格', content: '上格画面', textLineIndexes: [0] },
          { position: '下格', content: '下格画面', textLineIndexes: [2] },
        ],
      },
      textLines: ['第一行', '作者：张三', '第三行'],
    },
    '张三',
    [],
  )
  assert.equal(parsed.repaired, false)
  assert.deepEqual(parsed.textLines, ['第一行', '第三行'])
  assert.deepEqual(parsed.structure.panels[0]?.textLineIndexes, [0])
  assert.deepEqual(parsed.structure.panels[1]?.textLineIndexes, [1])
})

test('legacy duplicate or missing assignments are repaired deterministically', () => {
  const parsed = parsePageContent({
    structure: {
      ...structure,
      panels: [
        { position: '上格', content: '上格画面', textLineIndexes: [0, 99] },
        { position: '下格', content: '下格画面', textLineIndexes: [0, 1] },
      ],
    },
    textLines: ['第一行', '第二行', '第三行'],
  })
  assert.equal(parsed.repaired, true)
  assert.deepEqual(parsed.textLines, ['第一行', '第二行', '第三行'])
  const assigned = parsed.structure.panels.flatMap((panel) => panel.textLineIndexes)
  assert.deepEqual(
    assigned.sort((left, right) => left - right),
    [0, 1, 2],
  )
})

test('rejects only malformed structure skeletons so the model call can retry', () => {
  assert.throws(() => parsePageContent({ structure: null, textLines: [] }), /画面结构/)
  assert.throws(() => parsePageContent({ structure: { ...structure, panels: [] }, textLines: [] }), /画面结构不完整/)
  assert.throws(() => parsePageContent({ structure: { ...structure, panelCount: 3 }, textLines: [] }), /分格数不一致/)
})

test('formats a structure lock for the content page prompt', () => {
  const parsed = parsePageContent({
    structure,
    textLines: [
      { panel: 0, text: '上格文字' },
      { panel: 1, text: '下格文字' },
    ],
  })
  const lock = formatStructureLock(parsed.structure)
  assert.match(lock, /上下两格/)
  assert.match(lock, /上格/)
  assert.match(lock, /第1行/)
  assert.match(lock, /不能改变分格数量/)
  assert.equal(formatStructureLock(undefined), '')
})

test('sample version changes when the page structure changes', () => {
  const parsed = parsePageContent({
    structure,
    textLines: [
      { panel: 0, text: '第一行' },
      { panel: 1, text: '第二行' },
    ],
  })
  const plan = {
    index: 1,
    illustration: '厨房场景',
    textLines: parsed.textLines,
    structure: parsed.structure,
  }
  const base = sampleVersionOf({ analysisVersion: 'v1', config, language: 'zh', plans: [plan] })
  const changed = sampleVersionOf({
    analysisVersion: 'v1',
    config,
    language: 'zh',
    plans: [{ ...plan, structure: { ...parsed.structure, layout: '上下三格', panelCount: 3 } }],
  })
  assert.notEqual(base, changed)
})

test('cover structure tracks confirmed cover text lines and stays stable after JSON round-trip', () => {
  const lines = ['儿保打 99 分的辅食表', '6-8 月龄新手麻麻直接抄']
  const structure = coverStructureOf(lines)
  assert.equal(structure.layout, '封面金句整页')
  assert.equal(structure.panelCount, 1)
  assert.equal(structure.panels[0]?.position, '整页')
  assert.deepEqual(structure.panels[0]?.textLineIndexes, [0, 1])
  assert.deepEqual(JSON.parse(JSON.stringify(structure)), structure)
  const changed = coverStructureOf(['只保留一行'])
  assert.deepEqual(changed.panels[0]?.textLineIndexes, [0])
  assert.equal(changed.panelCount, 1)
  assert.equal(isCardStructure(changed), false)

  const twoPanel = coverStructureOf(lines, 'two-panel')
  assert.equal(twoPanel.layout, '封面金句双格')
  assert.equal(twoPanel.panelCount, 2)
  assert.deepEqual(twoPanel.panels[0]?.textLineIndexes, [0, 1])
  assert.deepEqual(twoPanel.panels[1]?.textLineIndexes, [])

  const legacy = coverStructureOf(lines, 'independent', true)
  assert.equal(legacy.layout, '封面自由构图（不锁定原图分格）')
})

test('validates fixed top-bottom card structures and allows a single last panel', () => {
  const card = {
    layout: '上下双格',
    panelCount: 2,
    panels: [
      { position: '上格', content: '上格画面', textLineIndexes: [0] },
      { position: '下格', content: '下格画面', textLineIndexes: [1] },
    ],
    textPlacement: '先上后下',
  }
  assert.equal(isCardStructure(card), true)
  assert.equal(validateCardStructure(card, 2), card)
  const single = {
    ...card,
    panelCount: 1,
    panels: [{ position: '上格', content: '单格画面', textLineIndexes: [0] }],
  }
  assert.equal(validateCardStructure(single, 1), single)
  assert.throws(() => validateCardStructure({ ...card, panelCount: 3 }, 2), /分格数|上下两格/)
  assert.throws(
    () => validateCardStructure({ ...card, panels: [card.panels[0], { ...card.panels[1], position: '中格' }] }, 2),
    /位置必须是/,
  )
  assert.throws(
    () => validateCardStructure({ ...card, panels: [card.panels[0], { ...card.panels[1], textLineIndexes: [] }] }, 1),
    /没有分配文字行/,
  )
})

test('validates quote-card single and double layouts in mixed positions', () => {
  const single = {
    layout: '金句整页',
    panelCount: 1,
    panels: [{ position: '整页', content: '整页大场景', textLineIndexes: [0, 1] }],
    textPlacement: '整页顶部大标题区，下方完整插画区',
  }
  assert.equal(isQuoteCardStructure(single), true)
  assert.equal(isCardStructure(single), true)
  assert.equal(validateCardStructure(single, 2), single)
  const double = {
    layout: '金句上下双格',
    panelCount: 2,
    panels: [
      { position: '上格', content: '上格画面', textLineIndexes: [0] },
      { position: '下格', content: '下格画面', textLineIndexes: [1] },
    ],
    textPlacement: '先上后下',
  }
  assert.equal(isQuoteCardStructure(double), true)
  assert.equal(validateCardStructure(double, 2), double)
  assert.throws(
    () => validateCardStructure({ ...single, panelCount: 2, panels: double.panels }, 2),
    /单格卡片必须且只能有 1 格/,
  )
  assert.throws(
    () => validateCardStructure({ ...double, panels: [double.panels[1], double.panels[0]] }, 2),
    /位置必须是/,
  )
})
