import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assertLinkUrl,
  detectPlatform,
  extractUrlFromText,
  normalizeDouyinComments,
  normalizeXhsComments,
} from './link-extract.mjs'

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

test('normalizes xhs DOM comments and fills missing fields from the API', () => {
  const raw = {
    comments: [
      {
        id: 'c1',
        author: '雨郁',
        userId: 'u1',
        content: '我母鸡是什么意思？',
        likeCount: 14,
        ipLocation: '江西',
        createdAt: '10-15',
        isSub: false,
        replyCount: 2,
        subs: [
          {
            id: 'c1-1',
            parentId: 'c1',
            author: '溢生菌',
            userId: 'u2',
            content: '香港话发音，我不知道的意思',
            likeCount: 39,
            ipLocation: '浙江',
            createdAt: '10-15',
            isSub: true,
            replyCount: 0,
          },
        ],
      },
    ],
    api: [
      {
        url: '//edith.xiaohongshu.com/api/sns/web/v2/comment/page?note_id=n1',
        data: {
          data: {
            comments: [
              {
                id: 'c2',
                content: '好尬啊 全是谐音梗',
                like_count: '9',
                ip_location: '德国',
                create_time: 1791983958000,
                user_info: { nickname: '小红薯', user_id: 'u3' },
                sub_comment_count: 0,
              },
            ],
          },
        },
      },
      {
        url: '//edith.xiaohongshu.com/api/sns/web/v2/comment/sub/page?note_id=n1&root_comment_id=c2',
        data: {
          data: {
            comments: [
              {
                id: 'c2-1',
                content: '[表情]',
                like_count: 0,
                create_time: 1791983959000,
                user_info: { nickname: 'A', user_id: 'u4' },
              },
            ],
          },
        },
      },
    ],
  }

  const comments = normalizeXhsComments(raw)
  assert.equal(comments.length, 4)
  const byId = new Map(comments.map((item) => [item.id, item]))
  assert.equal(byId.get('c1')?.isSub, false)
  assert.equal(byId.get('c1-1')?.parentId, 'c1')
  assert.equal(byId.get('c1-1')?.likeCount, 39)
  assert.equal(byId.get('c2')?.likeCount, 9)
  assert.equal(byId.get('c2-1')?.parentId, 'c2')
  assert.match(byId.get('c2')?.createdAt ?? '', /^2026-/)
})

test('normalizes douyin comments and reply lists', () => {
  const raw = {
    api: [
      {
        url: 'https://www.douyin.com/aweme/v1/web/comment/list/?aweme_id=1&cursor=0',
        data: {
          comments: [
            {
              cid: 'd1',
              text: '第一条',
              digg_count: 12,
              ip_label: '广东',
              create_time: 1791983958,
              reply_comment_total: 1,
              user: { nickname: 'A', uid: 'u1' },
              reply_comment: [
                {
                  cid: 'd1-1',
                  text: '回复',
                  digg_count: 2,
                  create_time: 1791983958,
                  user: { nickname: 'B', uid: 'u2' },
                },
              ],
            },
          ],
        },
      },
      {
        url: 'https://www.douyin.com/aweme/v1/web/comment/list/reply/?aweme_id=1&comment_id=d2',
        data: {
          comments: [
            {
              cid: 'd2-1',
              text: '二级回复',
              digg_count: 3,
              create_time: 1791983958,
              user: { nickname: 'C', uid: 'u3' },
            },
          ],
        },
      },
    ],
  }

  const comments = normalizeDouyinComments(raw)
  assert.equal(comments.length, 3)
  const byId = new Map(comments.map((item) => [item.id, item]))
  assert.equal(byId.get('d1')?.likeCount, 12)
  assert.equal(byId.get('d1-1')?.parentId, 'd1')
  assert.equal(byId.get('d2-1')?.parentId, 'd2')
  assert.match(byId.get('d1')?.createdAt ?? '', /^2026-/)
})
