import assert from 'node:assert/strict'
import test from 'node:test'
import { assertLinkUrl, detectPlatform, extractUrlFromText } from './link-extract.mjs'

test('detects xiaohongshu and douyin hosts only', () => {
  assert.equal(detectPlatform('https://xhslink.com/o/abc'), 'xhs')
  assert.equal(detectPlatform('https://www.xiaohongshu.com/explore/123'), 'xhs')
  assert.equal(detectPlatform('https://v.douyin.com/abc/'), 'douyin')
  assert.equal(detectPlatform('https://www.douyin.com/video/123'), 'douyin')
  assert.equal(detectPlatform('https://example.com/video/123'), null)
  assert.equal(detectPlatform('not a url'), null)
})

test('extracts the first link from share text and trims punctuation', () => {
  const text = '鸡不可湿、椒麻鸡 https://xhslink.com/o/1DPCHeAk9De，打开小红书即可看到'
  assert.equal(extractUrlFromText(text), 'https://xhslink.com/o/1DPCHeAk9De')
  assert.equal(extractUrlFromText('没有链接'), '')
})

test('rejects non-platform links', () => {
  assert.throws(() => assertLinkUrl('https://example.com/post/1'), /只支持小红书或抖音链接/)
  assert.throws(() => assertLinkUrl('ftp://xhslink.com/o/1'), /只支持 http/)
  assert.deepEqual(assertLinkUrl('https://xhslink.com/o/1'), {
    url: 'https://xhslink.com/o/1',
    platform: 'xhs',
  })
})
