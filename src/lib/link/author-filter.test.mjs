import assert from 'node:assert/strict'
import test from 'node:test'
import { stripAuthorLines } from './author-filter.ts'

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
