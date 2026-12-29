import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  ARTICLE_DEFAULT_CARDS,
  ARTICLE_MAX_CARDS,
  buildArticleCopyPrompt,
  clampArticleCardCount,
  cleanCoverTitle,
  formatArticlePlanToCopy,
  generateArticleCopy,
  parseArticlePlanJson,
} = await import('./article-copy.ts')

test('cleanCoverTitle 去掉分享链接、复制引导语、话题标签和 emoji，保留原标点数字', () => {
  assert.equal(
    cleanCoverTitle(
      '盘点那些一年一度的网红美食，你吃过几个？ https://xhslink.com/o/52MBqHozwzG 先复制一下，再到【小红书】打开查看笔记。',
    ),
    '盘点那些一年一度的网红美食，你吃过几个？',
  )
  assert.equal(
    cleanCoverTitle('十二个月应季水果指南：吃对健康又省钱！#时令水果 https://xhslink.com/o/3Jow'),
    '十二个月应季水果指南：吃对健康又省钱！',
  )
  assert.equal(cleanCoverTitle('看懂这组比喻，告别精神内耗# 创意文案玩法集'), '看懂这组比喻，告别精神内耗')
  assert.equal(cleanCoverTitle('《16部值得一看的神级电影》# 电影推荐'), '《16部值得一看的神级电影》')
  assert.equal(
    cleanCoverTitle('各大汉堡炸鸡必点清单，快喊你的干饭搭子一起冲🍔'),
    '各大汉堡炸鸡必点清单，快喊你的干饭搭子一起冲',
  )
  assert.equal(cleanCoverTitle('   '), '')
})

test('张数限制在 1–30，默认 30', () => {
  assert.equal(ARTICLE_DEFAULT_CARDS, 30)
  assert.equal(ARTICLE_MAX_CARDS, 30)
  assert.equal(clampArticleCardCount(undefined), 30)
  assert.equal(clampArticleCardCount(0), 1)
  assert.equal(clampArticleCardCount(99), 30)
  assert.equal(clampArticleCardCount('4'), 4)
})

test('初稿提示词锁定封面标题、说明 4 种版式和 30 张图目标条数', () => {
  const prompt = buildArticleCopyPrompt({ input: '盘点那些一年一度的网红美食，你吃过几个？' })
  assert.ok(prompt.includes('封面标题，已锁定，不要改写'))
  assert.ok(prompt.includes('盘点那些一年一度的网红美食，你吃过几个？'))
  assert.ok(prompt.includes('double-items 双条目'))
  assert.ok(prompt.includes('item-comment 条目+点评'))
  assert.ok(prompt.includes('contrast 对照'))
  assert.ok(prompt.includes('viewpoint 观点'))
  assert.ok(prompt.includes('默认请求生成 30 张图'))
  assert.ok(prompt.includes('items 目标数量为 60 条'))
  assert.ok(prompt.includes('2018 脏脏包'))
  assert.ok(prompt.includes('睡不到的那个'))
  assert.ok(prompt.includes('叫白月光'))
  assert.ok(prompt.includes('爱咬吸管的人'))
  assert.ok(prompt.includes('往往比较好色'))
  assert.ok(prompt.includes('1、穷地不考编'))
  assert.ok(prompt.includes('不要输出封面标题字段'))
  assert.ok(!prompt.includes('"coverTitle"'))
  assert.ok(prompt.includes('需要补充：'))
  assert.ok(!prompt.includes('本次版式必须使用'))
})

test('提示词支持指定版式、张数、角色设定和修改意见重写', () => {
  const contrast = buildArticleCopyPrompt({
    input: '看懂这组比喻，告别精神内耗',
    layout: 'contrast',
    count: 3,
    character: '豚啵啵\n蓝色小海豚',
  })
  assert.ok(contrast.includes('本次版式必须使用 contrast'))
  assert.ok(contrast.includes('items 目标数量为 6 条'))
  assert.ok(contrast.includes('豚啵啵'))

  const rewriting = buildArticleCopyPrompt({
    input: '看懂这组比喻，告别精神内耗',
    layout: 'contrast',
    count: 2,
    feedback: '更口语一点',
    current: {
      layout: 'contrast',
      prefixMode: 'none',
      items: [
        { title: '内耗', comment: '正在找屎吃' },
        { title: '执念', comment: '不是屎不吃' },
      ],
    },
  })
  assert.ok(rewriting.includes('当前文案方案'))
  assert.ok(rewriting.includes('修改意见'))
  assert.ok(rewriting.includes('更口语一点'))
  assert.ok(rewriting.includes('沿用当前方案的 layout'))
  assert.ok(rewriting.includes('正在找屎吃'))
})

test('解析四种版式并校验必填字段', () => {
  const doubleItems = parseArticlePlanJson(
    JSON.stringify({
      layout: 'double-items',
      prefixMode: 'number',
      items: [{ title: '想笑出声，看《功夫》', comment: '应忽略' }, { title: '想哭出声，看《忠犬八公》' }],
    }),
  )
  assert.equal(doubleItems.layout, 'double-items')
  assert.equal(doubleItems.prefixMode, 'number')
  assert.deepEqual(doubleItems.items, [{ title: '想笑出声，看《功夫》' }, { title: '想哭出声，看《忠犬八公》' }])

  const itemComment = parseArticlePlanJson(
    JSON.stringify({
      layout: 'item-comment',
      prefixMode: 'none',
      items: [{ title: '2018 脏脏包', comment: '排队抢、吃完满脸可可粉' }],
    }),
  )
  assert.equal(itemComment.layout, 'item-comment')
  assert.equal(itemComment.prefixMode, 'none')
  assert.equal(itemComment.items[0]?.comment, '排队抢、吃完满脸可可粉')

  const contrast = parseArticlePlanJson(
    JSON.stringify({
      layout: 'contrast',
      items: [
        { title: '内耗', comment: '正在找屎吃' },
        { title: '执念', comment: '不是屎不吃' },
      ],
    }),
  )
  assert.equal(contrast.items.length, 2)
  assert.equal(contrast.prefixMode, 'none')

  const viewpoint = parseArticlePlanJson(
    JSON.stringify({
      layout: 'viewpoint',
      items: [{ title: '读书是打开认知的天窗', comment: '把别人的经验变成自己的判断' }],
    }),
  )
  assert.equal(viewpoint.items[0]?.comment, '把别人的经验变成自己的判断')
})

test('解析要求 comment、过滤空项并支持 clarification', () => {
  assert.throws(
    () => parseArticlePlanJson(JSON.stringify({ layout: 'item-comment', items: [{ title: '只有标题', comment: '' }] })),
    /没有返回可用的文案条目/,
  )
  assert.throws(() => parseArticlePlanJson(JSON.stringify({ layout: 'bad', items: [] })), /没有返回有效的版式/)
  assert.throws(() => parseArticlePlanJson(JSON.stringify({ items: [] })), /没有返回有效的版式/)

  const clarify = parseArticlePlanJson(
    JSON.stringify({ layout: 'viewpoint', items: [], clarification: '需要补充：你的家乡是哪个城市？' }),
  )
  assert.deepEqual(clarify.items, [])
  assert.equal(clarify.clarification, '需要补充：你的家乡是哪个城市？')
})

test('解析时指定版式会覆盖模型版式，并按指定版式校验字段', () => {
  const forced = parseArticlePlanJson(
    JSON.stringify({
      layout: 'viewpoint',
      items: [{ title: '一月吃车厘子', comment: '' }],
    }),
    { layout: 'double-items' },
  )
  assert.equal(forced.layout, 'double-items')
  assert.deepEqual(forced.items, [{ title: '一月吃车厘子' }])
  assert.equal(forced.prefixMode, 'number')
})

test('formatArticlePlanToCopy：双条目每图两条并跨图连续编号', () => {
  const result = formatArticlePlanToCopy({
    layout: 'double-items',
    prefixMode: 'number',
    items: [
      { title: '想笑出声，看《功夫》' },
      { title: '想哭出声，看《忠犬八公》' },
      { title: '想吃美食', comment: '' },
      { title: '想喝奶茶' },
    ],
  })
  assert.deepEqual(result.issues, [])
  assert.equal(result.copies.length, 2)
  assert.equal(result.copies[0]?.top, '1、想笑出声，看《功夫》')
  assert.equal(result.copies[0]?.bottom, '2、想哭出声，看《忠犬八公》')
  assert.equal(result.copies[1]?.top, '3、想吃美食')
  assert.equal(result.copies[1]?.bottom, '4、想喝奶茶')
  assert.deepEqual(
    result.copies.map((item) => ({ index: item.index, origin: item.origin, layout: item.sourceLayout })),
    [
      { index: 0, origin: 'question', layout: 'text' },
      { index: 1, origin: 'question', layout: 'text' },
    ],
  )
  assert.equal(result.copies[0]?.sourceImageIndex, null)
  assert.equal(result.copies[0]?.inferredBottom, false)
})

test('formatArticlePlanToCopy：双条目奇数用 closing 或兜底收尾', () => {
  const withClosing = formatArticlePlanToCopy({
    layout: 'double-items',
    prefixMode: 'none',
    closing: '你最喜欢哪一个？',
    items: [{ title: '一月吃车厘子' }, { title: '二月吃草莓' }, { title: '三月吃菠萝' }],
  })
  assert.equal(withClosing.copies[1]?.top, '三月吃菠萝')
  assert.equal(withClosing.copies[1]?.bottom, '你最喜欢哪一个？')

  const fallback = formatArticlePlanToCopy({
    layout: 'double-items',
    prefixMode: 'number',
    items: [{ title: '唯一一条' }],
  })
  assert.equal(fallback.copies[0]?.top, '1、唯一一条')
  assert.equal(fallback.copies[0]?.bottom, '你怎么看？')
})

test('formatArticlePlanToCopy：条目+点评、观点、对照', () => {
  const itemComment = formatArticlePlanToCopy({
    layout: 'item-comment',
    prefixMode: 'none',
    items: [{ title: '2018 脏脏包', comment: '排队抢、吃完满脸可可粉' }],
  })
  assert.equal(itemComment.copies[0]?.top, '2018 脏脏包')
  assert.equal(itemComment.copies[0]?.bottom, '排队抢、吃完满脸可可粉')

  const viewpoint = formatArticlePlanToCopy({
    layout: 'viewpoint',
    prefixMode: 'none',
    items: [{ title: '读书是打开认知的天窗', comment: '把经验变成判断' }],
  })
  assert.equal(viewpoint.copies[0]?.top, '读书是打开认知的天窗')
  assert.equal(viewpoint.copies[0]?.bottom, '把经验变成判断')

  const contrast = formatArticlePlanToCopy({
    layout: 'contrast',
    prefixMode: 'none',
    items: [
      { title: '内耗', comment: '正在找屎吃' },
      { title: '执念', comment: '不是屎不吃' },
    ],
  })
  assert.equal(contrast.copies[0]?.top, '内耗=正在找屎吃')
  assert.equal(contrast.copies[0]?.bottom, '执念=不是屎不吃')
})

test('formatArticlePlanToCopy：标出超字/超行、空内容和上下格重复', () => {
  const result = formatArticlePlanToCopy({
    layout: 'item-comment',
    prefixMode: 'none',
    items: [
      { title: '上'.repeat(26), comment: '下' },
      { title: '重复', comment: '重复' },
      { title: '没有点评', comment: '' },
    ],
  })
  const messages = result.issues.map((issue) => `${issue.cardIndex}:${issue.panel}:${issue.message}`)
  assert.ok(messages.some((item) => item.includes('上格超过 22 字')))
  assert.ok(messages.some((item) => item.includes('上下格文案不能相同')))
  assert.ok(messages.some((item) => item.includes('下格文案不能为空')))
})

test('generateArticleCopy 未配置文本模型或输入为空时报错', async () => {
  await assert.rejects(() => generateArticleCopy({ input: '盘点网红美食' }), /未配置文本模型/)
  await assert.rejects(() => generateArticleCopy({ input: '   ' }), /请输入一句话或问题/)
})

test('formatArticlePlanToCopy 清理重复品牌与重复编号', () => {
  const result = formatArticlePlanToCopy({
    layout: 'double-items',
    prefixMode: 'number',
    items: [
      { title: 'Holiland 5、好利来，点冰山熔岩' },
      { title: '幸福西饼6、幸福西饼，点榴莲千层' },
      { title: '5、 5、鲍师傅，点芋泥奶贝' },
      { title: '泸溪河，点黄油年糕' },
    ],
  })
  assert.equal(result.copies[0]?.top, '1、好利来，点冰山熔岩')
  assert.equal(result.copies[0]?.bottom, '2、幸福西饼，点榴莲千层')
  assert.equal(result.copies[1]?.top, '3、鲍师傅，点芋泥奶贝')
  assert.equal(result.copies[1]?.bottom, '4、泸溪河，点黄油年糕')
})
