import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanXhsCopy, splitSentences } from './comicCopy.ts'

test('cleans hashtags, mentions and links without touching the copy', () => {
  const raw = '第一句。\n#压力大[话题]# @朋友 https://example.com\n第二句！'
  assert.equal(cleanXhsCopy(raw), '第一句。\n第二句！')
})

test('long sentences split at punctuation without losing characters', () => {
  const source = '这是很长很长的一句话，需要拆成两行来显示，不然标题会变得非常小，读者也看不清。'
  const units = splitSentences(source)
  assert.ok(units.length > 1)
  assert.equal(units.join(''), source)
})

test('cleans a lone hash and treats it as unusable', () => {
  assert.equal(cleanXhsCopy('#'), '')
})

test('keeps text after a lone hash', () => {
  assert.equal(cleanXhsCopy('# 冬季传染病'), '冬季传染病')
})
