import assert from 'node:assert/strict'
import test from 'node:test'
import { parseXhsHtml } from './xhs-extract.mjs'

test('prefers the note desc near the title over the author declaration', () => {
  const html = `
    <script>
      window.__INITIAL_STATE__ = {
        "note": {
          "desc":"作者声明：含ai生成内容",
          "title":"突然被这段话治愈了……",
          "desc":"压力已经够大了，还得一边难受一边做该做的事。",
          "user":{"userId":"u1","nickName":"济癫不癫"},
          "imageList":[]
        }
      }
    </script>
  `
  const note = parseXhsHtml(html)
  assert.equal(note.title, '突然被这段话治愈了……')
  assert.equal(note.desc, '压力已经够大了，还得一边难受一边做该做的事。')
  assert.equal(note.author, '济癫不癫')
})

test('falls back to the longest non-author desc when the title is missing', () => {
  const html = `"desc":"作者声明：含ai生成内容" "desc":"短文" "desc":"这是一段更长的笔记正文。"`
  const note = parseXhsHtml(html)
  assert.equal(note.desc, '这是一段更长的笔记正文。')
})

test('strips title and desc hashtags and merges topic tags', () => {
  const html = `
    <script>
      "title":"第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物",
      "desc":"正文第一段 #科普",
      "name":"冷知识","type":"topic"
    </script>
  `
  const note = parseXhsHtml(html)
  assert.equal(note.title, '第4集 | 500个生活冷知识第四集。')
  assert.ok(!note.desc.includes('#'))
  assert.deepEqual(note.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
})
