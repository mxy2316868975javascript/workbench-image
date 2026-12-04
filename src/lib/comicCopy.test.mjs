import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanXhsCopy, countCopy, splitCopy, splitSentences } from './comicCopy.ts'

test('cleans hashtags, mentions and links without touching the copy', () => {
  const raw = '第一句。\n#压力大[话题]# @朋友 https://example.com\n第二句！'
  assert.equal(cleanXhsCopy(raw), '第一句。\n第二句！')
})

test('splits sentences into two panels per page', () => {
  const result = splitCopy('第一句。第二句！第三句？')
  assert.equal(result.pages.length, 2)
  assert.deepEqual(result.pages[0].panels, ['第一句。', '第二句！'])
  assert.deepEqual(result.pages[1].panels, ['第三句？', ''])
  assert.equal(result.truncated, false)
})

test('respects explicit line breaks', () => {
  const result = splitCopy('第一行\n第二行\n第三行\n第四行')
  assert.equal(result.pages.length, 2)
  assert.deepEqual(result.pages[0].panels, ['第一行', '第二行'])
})

test('long sentences split at punctuation without losing characters', () => {
  const source = '这是很长很长的一句话，需要拆成两行来显示，不然标题会变得非常小，读者也看不清。'
  const units = splitSentences(source)
  assert.ok(units.length > 1)
  assert.equal(units.join(''), source)
})

test('caps pages and reports truncation', () => {
  const source = Array.from({ length: 30 }, (_, index) => `第${index + 1}句。`).join('')
  const result = splitCopy(source, { maxPages: 3 })
  assert.equal(result.pages.length, 3)
  assert.equal(result.sentences.length, 30)
  assert.equal(result.pages.flatMap((page) => page.panels).filter(Boolean).length, 6)
  assert.equal(result.truncated, true)
})

test('cleans a lone hash and treats it as unusable', () => {
  assert.equal(cleanXhsCopy('#'), '')
  assert.equal(countCopy('#').usable, false)
})

test('keeps text after a lone hash', () => {
  assert.equal(cleanXhsCopy('# 冬季传染病'), '冬季传染病')
})

test('counts chars, sentences and capped pages', () => {
  const count = countCopy('第一句。第二句！第三句？', 2)
  assert.equal(count.chars, 12)
  assert.equal(count.sentences, 3)
  assert.equal(count.pages, 2)
  assert.equal(count.truncated, false)
  assert.equal(count.usable, true)
})
