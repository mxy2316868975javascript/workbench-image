import { describe, expect, it } from 'vitest'
import {
  cleanXhsNoteTitle,
  decodeHtmlEntities,
  extractXhsNoteId,
  extractXhsShareUrl,
  filterXhsNoteImages,
  normalizeXhsImageUrl,
  normalizeXhsShareUrl,
  xhsImageDedupeKey,
} from './xhs'

const SHARE_TEXT =
  '家道衰微的7个征兆，你中了几条？ 一家人过日子，最怕... https://xhslink.cn/o/2umqTr3fYB6 这篇笔记在【小红书】等你发现~'

const NOTE_URL =
  'https://www.xiaohongshu.com/explore/6af907810000000023013df7?xsec_token=CB4haFs3hIm2In2ejLYclpAsSJSLd6SF3MYCj_vUFICYo=&xsec_source=app_share'

const STATE_IMAGES = [
  'http://sns-webpic-qc.xhscdn.com/202611230922/19a07c604274e3392950878356508edc/1040g008327i5fsudng6g5qn78dcj5t091gh5ql8!nd_dft_wlteh_webp_3',
  'http://sns-webpic-qc.xhscdn.com/202611230922/a7023e8b639a958739d5ecf2ed3b41d2/1040g2sg327isd3k2n6k05qn78dcj5t09dcfbe00!nd_dft_wlteh_webp_3',
  'http://sns-webpic-qc.xhscdn.com/202611230922/c59d7461f16466e758112592a73e63e2/1040g2sg327isd3k2n6kg5qn78dcj5t09f7cqdg0!nd_dft_wlteh_webp_3',
  'http://sns-webpic-qc.xhscdn.com/202611230922/5c8688e7b14a186115cd49cee5a52634/1040g008327i5fsudng1g5qn78dcj5t095vc4qq0!nd_dft_wlteh_webp_3',
  'http://sns-webpic-qc.xhscdn.com/202611230922/7efc773e84f1f75c1f1c8787a4ee09df/1040g008327i5fsudng005qn78dcj5t09e9kb6s8!nd_dft_wlteh_webp_3',
  'http://sns-webpic-qc.xhscdn.com/202611230922/5015ba15bcd681597554ab6eb0074e78/1040g008327i5fsudng405qn78dcj5t09n5uc30g!nd_dft_wlteh_webp_3',
  'http://sns-webpic-qc.xhscdn.com/202611230922/193e38d10e2bcacb59e25483c7502562/1040g008327i5fsudng305qn78dcj5t09ics5fug!nd_dft_wlteh_webp_3',
]

const DOM_NOISE = [
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
  'https://fe-static.xhscdn.com/formula-static/xhs-pc-web/public/resource/svg/standardSearchIcon.8bb9dd9c.svg',
  'https://sns-avatar-qc.xhscdn.com/avatar/1040g2jo32756sbuq766g5qn78dcj5t09o2qf74g?imageView2/2/w/60/format/webp|imageMogr2/strip',
  'https://sns-webpic-qc.xhscdn.com/202611230921/441e9bca4206151cf964ec963bf54073/comment/1040g2h0327kv50lsn6005qihoq03v204mci1cf0!nc_n_webp_mw_1',
]

/** 首页信息流里其他笔记的封面：纯函数无法与当前笔记图片区分，由服务端优先只用 state 图片来规避 */
const FEED_IMAGE =
  'https://sns-webpic-qc.xhscdn.com/202611230921/47754bfb5b5f4cd6bd67248c6b6a954f/notes_pre_post/1040g3k8326l9ve8a467g5q1j6l02nou5jqsa06g!nc_n_webp_mw_1'

describe('extractXhsShareUrl', () => {
  it('从整段分享文案里提取短链', () => {
    expect(extractXhsShareUrl(SHARE_TEXT)).toBe('https://xhslink.cn/o/2umqTr3fYB6')
  })

  it('支持裸域名并升级为 https', () => {
    expect(extractXhsShareUrl('复制打开 xhslink.cn/o/abc123 看看')).toBe('https://xhslink.cn/o/abc123')
  })

  it('支持笔记长链并保留 xsec_token', () => {
    expect(extractXhsShareUrl(NOTE_URL)).toBe(NOTE_URL)
  })

  it('忽略非小红书链接和伪装域名', () => {
    expect(extractXhsShareUrl('https://example.com/explore/6af907810000000023013df7')).toBeNull()
    expect(extractXhsShareUrl('https://xhslink.cn.evil.com/o/abc')).toBeNull()
    expect(extractXhsShareUrl('https://evil.com/?next=https://xhslink.cn/o/abc')).toBeNull()
  })

  it('忽略带账号密码的 URL', () => {
    expect(normalizeXhsShareUrl('https://user:pass@xhslink.cn/o/abc')).toBeNull()
  })

  it('剥掉链接末尾的中文标点', () => {
    expect(extractXhsShareUrl('看这个 https://xhslink.cn/o/abc123，很有意思')).toBe(
      'https://xhslink.cn/o/abc123',
    )
  })
})

describe('extractXhsNoteId', () => {
  it('从 explore / discovery 链接提取 note id', () => {
    expect(extractXhsNoteId(NOTE_URL)).toBe('6af907810000000023013df7')
    expect(
      extractXhsNoteId('https://www.xiaohongshu.com/discovery/item/6af907810000000023013df7'),
    ).toBe('6af907810000000023013df7')
  })
})

describe('图片地址校验', () => {
  it('把 http 图片升级为 https 并保留处理后缀', () => {
    const normalized = normalizeXhsImageUrl(STATE_IMAGES[0])
    expect(normalized).toBe(STATE_IMAGES[0].replace('http://', 'https://'))
  })

  it('拒绝内网 / 非 CDN / 带端口的地址', () => {
    expect(normalizeXhsImageUrl('http://127.0.0.1:8080/a.webp')).toBeNull()
    expect(normalizeXhsImageUrl('https://evil.com/a.webp')).toBeNull()
    expect(normalizeXhsImageUrl('https://sns-webpic-qc.xhscdn.com.evil.com/a.webp')).toBeNull()
    expect(normalizeXhsImageUrl('https://sns-webpic-qc.xhscdn.com:8443/a.webp')).toBeNull()
    expect(normalizeXhsImageUrl('https://user:pass@sns-webpic-qc.xhscdn.com/a.webp')).toBeNull()
    expect(normalizeXhsImageUrl('data:image/png;base64,AAAA')).toBeNull()
  })

  it('同一张图的预览图与正式图使用同一个去重键', () => {
    const preview =
      'https://sns-webpic-qc.xhscdn.com/202611230922/755fb422a72c2c370988b3a396793fce/1040g008327i5fsudng6g5qn78dcj5t091gh5ql8!nd_prv_wlteh_webp_3'
    expect(xhsImageDedupeKey(preview)).toBe(xhsImageDedupeKey(STATE_IMAGES[0]))
  })
})

describe('filterXhsNoteImages', () => {
  it('保留 7 张笔记图，过滤头像 / 评论 / 图标，并按 state 顺序去重', () => {
    const images = filterXhsNoteImages([
      ...STATE_IMAGES,
      ...DOM_NOISE,
      // 同一张图的不同尺寸和 host 应该被去重，且保留 nd_dft
      STATE_IMAGES[0].replace('http://', 'https://').replace('19a07c604274e3392950878356508edc', 'b82203e5ff199076c18891dc97edbcfa'),
      STATE_IMAGES[1].replace('nd_dft', 'nd_prv'),
      'https://sns-webpic-qc.xhscdn.com/202611230922/aaaa/1040g008327i5fsudng6g5qn78dcj5t091gh5ql8!nd_prv_wlteh_webp_3',
    ])
    expect(images).toHaveLength(7)
    expect(images[0].url).toContain('19a07c604274e3392950878356508edc')
    expect(images[0].url).toContain('!nd_dft')
    expect(images[6].url).toContain('1040g008327i5fsudng305qn78dcj5t09ics5fug')
  })

  it('过滤后为空时返回空数组', () => {
    expect(filterXhsNoteImages(DOM_NOISE)).toEqual([])
  })

  it('超过三十张也不按数量截断', () => {
    const images = Array.from({ length: 35 }, (_, index) =>
      `https://sns-webpic-qc.xhscdn.com/202611230921/hash-${index}/1040g008327i5fsudng${String(index).padStart(2, '0')}qn78dcj5t09ics5fug!nd_dft_wlteh_webp_3`,
    )
    expect(filterXhsNoteImages(images)).toHaveLength(35)
  })

  it('不按业务含义猜测：普通 CDN 图片会被保留（由服务端容器范围控制）', () => {
    expect(filterXhsNoteImages([FEED_IMAGE])).toHaveLength(1)
  })
})

describe('标题清理', () => {
  it('去掉小红书站点后缀并解码实体', () => {
    expect(cleanXhsNoteTitle('家道衰微的7个征兆，你中了几条？ - 小红书')).toBe(
      '家道衰微的7个征兆，你中了几条？',
    )
    expect(cleanXhsNoteTitle('A &amp; B - rednote')).toBe('A & B')
  })

  it('丢弃通用站点标题', () => {
    expect(cleanXhsNoteTitle('小红书 - 你的生活兴趣社区')).toBe('')
  })

  it('解码数字实体', () => {
    expect(decodeHtmlEntities('&#39;x&#x27;')).toBe("'x'")
    expect(decodeHtmlEntities('&#99999999;')).toBe('&#99999999;')
  })
})
