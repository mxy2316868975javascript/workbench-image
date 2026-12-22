import assert from 'node:assert/strict'
import test from 'node:test'
import { parseInlineMarkdown, parseMarkdownLite } from './markdown-lite.ts'

test('parses bold title, bullet list and paragraphs', () => {
  const blocks = parseMarkdownLite('**一句话核心**\n\n- 要点一\n- 要点二\n\n#话题 #标签')
  assert.deepEqual(blocks, [
    { type: 'paragraph', spans: [{ text: '一句话核心', bold: true }] },
    {
      type: 'list',
      ordered: false,
      items: [[{ text: '要点一', bold: false }], [{ text: '要点二', bold: false }]],
    },
    { type: 'paragraph', spans: [{ text: '#话题 #标签', bold: false }] },
  ])
})

test('does not treat hashtags without space as headings', () => {
  const blocks = parseMarkdownLite('#标题\n## 小标题')
  assert.equal(blocks[0].type, 'paragraph')
  assert.equal(blocks[1].type, 'heading')
  assert.equal(blocks[1].level, 2)
})

test('parses inline bold segments', () => {
  assert.deepEqual(parseInlineMarkdown('前**重点**后'), [
    { text: '前', bold: false },
    { text: '重点', bold: true },
    { text: '后', bold: false },
  ])
})
