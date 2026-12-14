import assert from 'node:assert/strict'
import test from 'node:test'
import { collectAuthorTerms, findForeignAuthorHits, scrubAuthorText, stripAuthorLines } from './author-filter.ts'

const AUTHOR = '图解万物'

test('removes common credit lines', () => {
  const lines = [
    '原创作者：@图解万物',
    '作者：@图解万物',
    '图文：@图解万物',
    '图/文：@图解万物',
    '@图解万物',
    '小红书号：12345678',
    '抖音号：12345678',
    'by @illustrator',
    '来源：小红书',
  ]
  assert.deepEqual(stripAuthorLines(lines, AUTHOR), [])
})

test('removes short lines that only mention the author name', () => {
  assert.deepEqual(stripAuthorLines(['图解万物'], AUTHOR), [])
  assert.deepEqual(stripAuthorLines(['本页由 图解万物 整理'], AUTHOR), [])
})

test('keeps normal content', () => {
  const lines = ['1. 忘忧草其实是黄花菜。', '2. 肯德基和必胜客属于同一个公司。']
  assert.deepEqual(stripAuthorLines(lines, AUTHOR), lines)
})

test('keeps long sentences mentioning the author by chance', () => {
  const line = '图解万物是一种把知识画成图的方法，这里讲的是它的由来和用法'
  assert.deepEqual(stripAuthorLines([line], AUTHOR), [line])
})

test('drops blank lines and tolerates missing author', () => {
  assert.deepEqual(stripAuthorLines(['', '  ', '正文'], ''), ['正文'])
})

test('collects author names and handles from OCR text', () => {
  const terms = collectAuthorTerms({
    author: '嗨 momo',
    authorId: '',
    texts: ['原创作者：@图解万物', '© 图解万物 出品', '正文里没有账号'],
  })
  assert.ok(terms.includes('嗨 momo'))
  assert.ok(terms.includes('图解万物'))
  assert.ok(!terms.includes('正文里没有账号'))
})

test('scrubs inline credits from prose', () => {
  assert.equal(scrubAuthorText('千万别这么干！原创作者：@图解万物', ['图解万物']), '千万别这么干！')
  assert.equal(scrubAuthorText('图解万物 出品｜生活冷知识', ['图解万物']), '｜生活冷知识')
  assert.equal(scrubAuthorText('正文 @somebody 继续', []), '正文 继续')
})

test('flags third-party signatures but allows the configured one', () => {
  const hits = findForeignAuthorHits(
    ['@嗨 momo', '原创作者：@图解万物', '图文：@图解万物', '1. 忘忧草其实是黄花菜。'],
    ['@嗨 momo'],
    ['图解万物'],
  )
  assert.deepEqual(hits, ['原创作者：@图解万物', '图文：@图解万物'])
})

test('flags any signature line when no allowed handle is set', () => {
  const hits = findForeignAuthorHits(['小红书号：12345678', '版权归原作者所有'], [])
  assert.equal(hits.length, 2)
})
