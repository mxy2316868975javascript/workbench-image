import assert from 'node:assert/strict'
import test from 'node:test'
import { collectFactCandidates, limitFactCandidates, parseFactCards, wrapFactLines } from './fact-cards.ts'

function noteContent(overrides = {}) {
  return {
    caption: { cleaned: '备用正文' },
    images: [
      {
        id: 'img-0',
        index: 0,
        dataUrl: '',
        role: 'slide',
        textBlocks: [
          { type: 'paragraph', text: '1. 第一张图的第一条事实。' },
          { type: 'paragraph', text: '2. 第一张图的第二条事实。' },
        ],
        description: '画面一',
        characters: [],
        style: '',
        props: [],
        confidence: 0.9,
      },
      {
        id: 'img-1',
        index: 1,
        dataUrl: '',
        role: 'slide',
        textBlocks: [
          { type: 'paragraph', text: '3. 第二张图的第一条事实。' },
          { type: 'paragraph', text: '4. 第二张图的第二条事实。' },
          { type: 'paragraph', text: '5. 第二张图的第三条事实。' },
        ],
        description: '画面二',
        characters: [],
        style: '',
        props: [],
        confidence: 0.9,
      },
    ],
    segments: [],
    characters: [],
    structure: {
      contentType: 'other',
      sections: [],
      keyPoints: [],
      quotes: [],
      cta: '',
      delivery: { recommended: 'verbatim', estimatedPages: 1 },
    },
    quality: { chars: 20, sentences: 5, ocrCoverage: 1, warnings: [], usable: true },
    ...overrides,
  }
}

function imageFixture(textBlocks, index = 0) {
  return {
    id: `img-${index}`,
    index,
    dataUrl: '',
    role: 'slide',
    textBlocks,
    description: '',
    characters: [],
    style: '',
    props: [],
    confidence: 1,
  }
}

function candidates(count) {
  return Array.from({ length: count }, (_, index) => {
    const id = `fact-${index + 1}`
    const imageIndex = index % 2
    const text = `第${index + 1}条金句`
    return {
      id,
      text,
      lines: [text],
      sourceImageIndexes: [imageIndex],
      sourceSegmentIds: [],
    }
  })
}

test('collects numbered facts from image text blocks in reading order with sources', () => {
  const facts = collectFactCandidates(noteContent())
  assert.deepEqual(
    facts.map((fact) => fact.id),
    ['fact-1', 'fact-2', 'fact-3', 'fact-4', 'fact-5'],
  )
  assert.equal(facts[0]?.text, '第一张图的第一条事实')
  assert.deepEqual(facts[0]?.sourceImageIndexes, [0])
  assert.deepEqual(facts[2]?.sourceImageIndexes, [1])
  assert.ok(facts[0]?.lines.every((line) => Array.from(line).length <= 10))
})

test('excludes the cover source image when requested', () => {
  const facts = collectFactCandidates(noteContent(), { excludeImageIndexes: [0] })
  assert.deepEqual(
    facts.map((fact) => fact.text),
    ['第二张图的第一条事实', '第二张图的第二条事实', '第二张图的第三条事实'],
  )
  assert.ok(facts.every((fact) => fact.sourceImageIndexes.every((index) => index === 1)))
})

test('falls back to selected segments and caption when images have no text', () => {
  const content = noteContent({
    images: [],
    segments: [
      { id: 'seg-1', text: '第一段里有事实。', source: 'ocr', kind: 'paragraph', selected: true },
      { id: 'seg-2', text: '未选中的段落。', source: 'ocr', kind: 'paragraph', selected: false },
      { id: 'seg-3', text: '第二段也有事实。', source: 'caption', kind: 'paragraph', selected: true },
    ],
  })
  const facts = collectFactCandidates(content)
  assert.deepEqual(
    facts.map((fact) => fact.sourceSegmentIds[0]),
    ['seg-1', 'seg-3'],
  )
  const fallback = collectFactCandidates(
    noteContent({
      images: [],
      segments: [],
      caption: { cleaned: '备用正文里有一条事实。' },
    }),
  )
  assert.deepEqual(
    fallback.map((fact) => fact.text),
    ['备用正文里有一条事实'],
  )
})

test('drops noise and merges multi-line title fragments into one complete title', () => {
  const facts = collectFactCandidates(
    noteContent({
      images: [
        imageFixture([
          { type: 'title', text: '自己才是' },
          { type: 'title', text: '这细碎生活里' },
          { type: 'title', text: '唯一的光' },
        ]),
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => [fact.text, fact.sourceImageIndexes]),
    [['自己才是这细碎生活里唯一的光', [0]]],
  )
})

test('cleans mnemonic tails and OCR fragments on numbered and unnumbered images', () => {
  const facts = collectFactCandidates(
    noteContent({
      images: [
        imageFixture([
          { type: 'paragraph', text: '100,000发子弹' },
          { type: 'paragraph', text: '1. 海湾战争时平均十万发子弹打死一人。记得牢' },
          { type: 'paragraph', text: '记得牢' },
          { type: 'paragraph', text: '2. 上厕所时看书，记得特别牢' },
          { type: 'paragraph', text: '盐水解辣' },
          { type: 'paragraph', text: '3. 猫头鹰的眼睛比脑子大。' },
          { type: 'paragraph', text: '唯一能飞' },
          { type: 'paragraph', text: '4. 蝙蝠是唯一能飞的哺乳动物。' },
          { type: 'paragraph', text: 'Europe' },
        ]),
        imageFixture(
          [
            { type: 'title', text: '先看这一条' },
            { type: 'paragraph', text: '情绪很贵' },
          ],
          1,
        ),
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => fact.text),
    [
      '海湾战争时平均十万发子弹打死一人',
      '上厕所时看书',
      '猫头鹰的眼睛比脑子大',
      '蝙蝠是唯一能飞的哺乳动物',
      '先看这一条',
      '情绪很贵',
    ],
  )
})

test('strips list numbers when the next character is a digit and ignores numbered-page labels', () => {
  const facts = collectFactCandidates(
    noteContent({
      images: [
        imageFixture([
          { type: 'paragraph', text: '100,000+' },
          { type: 'paragraph', text: '48. 人的一生平均会吐2.8万升唾液，足够灌满两个泳池。' },
          { type: 'paragraph', text: '49.2015年中国互联网用户的数量有望超过8亿。' },
          { type: 'paragraph', text: '50. 大脑每秒钟有超过100,000种的化学反应。' },
          { type: 'paragraph', text: '我我我我' },
          { type: 'paragraph', text: 'GUCCI' },
        ]),
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => fact.text),
    [
      '人的一生平均会吐2.8万升唾液，足够灌满两个泳池',
      '2015年中国互联网用户的数量有望超过8亿',
      '大脑每秒钟有超过100,000种的化学反应',
    ],
  )
})

test('splits sentence-ended facts but does not merge separate blocks', () => {
  const facts = collectFactCandidates(
    noteContent({
      images: [
        imageFixture([
          { type: 'paragraph', text: '第一句是完整事实。第二句也是完整事实。' },
          { type: 'paragraph', text: '另一个块里的事实' },
          { type: 'paragraph', text: '末尾残片' },
        ]),
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => fact.text),
    ['第一句是完整事实', '第二句也是完整事实', '另一个块里的事实', '末尾残片'],
  )
})

test('joins numbered continuation lines within the same source block only', () => {
  const facts = collectFactCandidates(
    noteContent({
      images: [
        imageFixture([{ type: 'paragraph', text: '1. 第一行接着写\n下半句说明。' }]),
        imageFixture([{ type: 'paragraph', text: '2. 第二张图事实。' }], 1),
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => fact.text),
    ['第一行接着写下半句说明', '第二张图事实'],
  )
})

test('does not merge numbered continuation lines across source images', () => {
  const facts = collectFactCandidates(
    noteContent({
      images: [
        {
          id: 'img-0',
          index: 0,
          dataUrl: '',
          role: 'slide',
          textBlocks: [{ type: 'paragraph', text: '1. 第一张图的事实。' }],
          description: '',
          characters: [],
          style: '',
          props: [],
          confidence: 1,
        },
        {
          id: 'img-1',
          index: 1,
          dataUrl: '',
          role: 'slide',
          textBlocks: [{ type: 'paragraph', text: '第二张图独立延续的文字。' }],
          description: '',
          characters: [],
          style: '',
          props: [],
          confidence: 1,
        },
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => fact.sourceImageIndexes),
    [[0], [1]],
  )
  assert.ok(!facts[0]?.text.includes('第二张图'))
})

test('merges duplicate facts and keeps all source images', () => {
  const content = noteContent({
    images: [
      {
        id: 'a',
        index: 0,
        dataUrl: '',
        role: 'slide',
        textBlocks: [{ type: 'paragraph', text: '同一行事实。' }],
        description: '',
        characters: [],
        style: '',
        props: [],
        confidence: 1,
      },
      {
        id: 'b',
        index: 1,
        dataUrl: '',
        role: 'slide',
        textBlocks: [{ type: 'paragraph', text: '同一行事实。' }],
        description: '',
        characters: [],
        style: '',
        props: [],
        confidence: 1,
      },
    ],
  })
  const facts = collectFactCandidates(content)
  assert.equal(facts.length, 1)
  assert.deepEqual(facts[0]?.sourceImageIndexes, [0, 1])
})

test('filters overlong clauses instead of splitting them into candidates', () => {
  const facts = collectFactCandidates(
    noteContent({
      images: [
        imageFixture([
          {
            type: 'paragraph',
            text: '这是一条很长的冷知识事实，用来检查折行时不会丢字也不会改字，还会继续补充更多细节，以及其他很多内容。',
          },
          { type: 'paragraph', text: '保留这条短事实。' },
        ]),
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => fact.text),
    ['保留这条短事实'],
  )
})

test('filters a 42-character clause whose only line breaks start with punctuation', () => {
  const blocked = '跟你在一起，会跟你的父母一样：担心你晚上出门会不安全、操心你和谁一起出去，是不是靠谱'
  assert.equal(Array.from(blocked).length, 42)
  const facts = collectFactCandidates(
    noteContent({
      images: [
        imageFixture([
          { type: 'paragraph', text: `${blocked}。` },
          { type: 'paragraph', text: '保留这条短事实。' },
        ]),
      ],
    }),
  )
  assert.deepEqual(
    facts.map((fact) => fact.text),
    ['保留这条短事实'],
  )
})

test('wrapFactLines keeps punctuation off line starts and avoids orphan tails', () => {
  const boundary = wrapFactLines('一二三四五六七八九十，后半句', 10)
  assert.equal(boundary.join(''), '一二三四五六七八九十，后半句')
  assert.ok(boundary.every((line) => Array.from(line).length <= 10))
  assert.ok(boundary.every((line) => !/^[，,。！？!?；;、：:]/.test(line)))

  const terminal = wrapFactLines('一二三四五六七八九十。', 10)
  assert.equal(terminal.join(''), '一二三四五六七八九十。')
  assert.ok((terminal[terminal.length - 1]?.length ?? 0) >= 3)

  const ascii = wrapFactLines('长度1234567890结束', 8)
  assert.equal(ascii.join(''), '长度1234567890结束')
  assert.ok(ascii.some((line) => line.includes('1234567890')))
})

test('parses mixed single-page and stacked quote-card pages with one complete title per panel', () => {
  const facts = candidates(6)
  facts[0] = {
    id: 'fact-1',
    text: '海湾战争时平均十万发子弹打死一人',
    lines: ['海湾战争时平均', '十万发子弹打死一人'],
    sourceImageIndexes: [0],
    sourceSegmentIds: [],
  }
  const raw = JSON.stringify({
    pages: [
      {
        layout: 'single',
        panels: [
          {
            factId: 'fact-1',
            lines: ['海湾战争时平均', '十万发子弹打死一人'],
            illustration: '整页大场景',
          },
        ],
      },
      {
        layout: 'double',
        panels: [
          { factId: 'fact-2', lines: ['第2条金句'], illustration: '上格画面' },
          { factId: 'fact-3', lines: ['第3条金句'], illustration: '下格画面' },
        ],
      },
      {
        layout: 'single',
        panels: [{ factId: 'fact-4', lines: ['第4条金句'], illustration: '末页大场景' }],
      },
      {
        layout: 'double',
        panels: [
          { factId: 'fact-5', lines: ['第5条金句'], illustration: '上格画面' },
          { factId: 'fact-6', lines: ['第6条金句'], illustration: '下格画面' },
        ],
      },
    ],
  })
  const cards = parseFactCards(raw, facts)
  assert.equal(cards.length, 4)
  assert.equal(cards[0]?.structure.layout, '金句整页')
  assert.equal(cards[0]?.structure.panelCount, 1)
  assert.equal(cards[0]?.structure.panels[0]?.position, '整页')
  assert.deepEqual(cards[0]?.structure.panels[0]?.textLineIndexes, [0, 1])
  assert.deepEqual(cards[0]?.textLines, ['海湾战争时平均', '十万发子弹打死一人'])
  assert.deepEqual(cards[0]?.structure.panels[0]?.source, {
    imageIndexes: [0],
    segmentIds: [],
    factId: 'fact-1',
  })
  assert.equal(cards[1]?.structure.layout, '金句上下双格')
  assert.deepEqual(
    cards[1]?.structure.panels.map((panel) => [
      panel.position,
      panel.content,
      panel.textLineIndexes,
      panel.source?.factId,
    ]),
    [
      ['上格', '上格画面', [0], 'fact-2'],
      ['下格', '下格画面', [1], 'fact-3'],
    ],
  )
  assert.equal(cards[2]?.structure.layout, '金句整页')
  assert.equal(cards[3]?.structure.layout, '金句上下双格')
  assert.deepEqual(
    cards.flatMap((card) => card.textLines),
    facts.flatMap((fact) => fact.lines),
  )
})

test('repairs overlong model lines with balanced punctuation-aware split', () => {
  const text = '一二三四五六七八九十，一二三四五六七八九十，一二三四五六七八九十，一二'
  const fact = [{ ...candidates(1)[0], text, lines: [text] }]
  const cards = parseFactCards(
    JSON.stringify({
      pages: [{ layout: 'single', panels: [{ factId: 'fact-1', lines: [text], illustration: '画面' }] }],
    }),
    fact,
  )
  assert.equal(cards[0]?.textLines.length, 3)
  assert.ok(cards[0]?.textLines.every((line) => Array.from(line).length <= 14))
  assert.ok(cards[0]?.textLines.every((line) => !/^[，,]/.test(line)))
  assert.equal(cards[0]?.textLines.join(''), text)
})

test('rebalances a short final title line when fewer balanced lines fit', () => {
  const facts = [
    {
      ...candidates(1)[0],
      text: '袋鼠走路是用跳的，因为它们无法移动单一只脚',
      lines: ['袋鼠走路是用跳的，', '因为它们无法移动单一只脚'],
    },
    {
      ...candidates(1)[0],
      id: 'fact-2',
      text: '猫头鹰的眼睛比脑子大',
      lines: ['猫头鹰的眼睛比脑子大'],
    },
    {
      ...candidates(1)[0],
      id: 'fact-3',
      text: '全世界约有13%的人是左撇子',
      lines: ['全世界约有13%的人是左撇子'],
    },
    {
      ...candidates(1)[0],
      id: 'fact-4',
      text: '蝙蝠是唯一能飞的哺乳动物',
      lines: ['蝙蝠是唯一能飞的哺乳动物'],
    },
  ]
  const raw = JSON.stringify({
    pages: [
      {
        layout: 'double',
        panels: [
          {
            factId: 'fact-1',
            lines: ['袋鼠走路是用跳的，', '因为它们无法移动', '单一只脚'],
            illustration: '上格',
          },
          { factId: 'fact-2', lines: ['猫头鹰的眼睛', '比脑子大'], illustration: '下格' },
        ],
      },
      {
        layout: 'single',
        panels: [
          {
            factId: 'fact-3',
            lines: ['全世界约有13%的人', '是左撇子'],
            illustration: '整页',
          },
        ],
      },
      {
        layout: 'single',
        panels: [
          {
            factId: 'fact-4',
            lines: ['蝙蝠是唯一能飞的', '哺乳动物'],
            illustration: '整页',
          },
        ],
      },
    ],
  })
  const cards = parseFactCards(raw, facts)
  assert.deepEqual(cards[0]?.textLines.slice(0, 2), ['袋鼠走路是用跳的，', '因为它们无法移动单一只脚'])
  assert.deepEqual(cards[0]?.textLines.slice(2), ['猫头鹰的眼睛比脑子大'])
  assert.deepEqual(cards[1]?.textLines, ['全世界约有13%的人', '是左撇子'])
  assert.deepEqual(cards[2]?.textLines, ['蝙蝠是唯一能飞的', '哺乳动物'])
})

test('rebalances a title to avoid splitting a numeral and measure phrase', () => {
  const facts = [
    {
      ...candidates(1)[0],
      text: '海湾战争时平均十万发子弹打死一人',
      lines: ['海湾战争时平均', '十万发子弹打死一人'],
    },
  ]
  const cards = parseFactCards(
    JSON.stringify({
      pages: [
        {
          layout: 'single',
          panels: [
            {
              factId: 'fact-1',
              lines: ['海湾战争时平均十万发', '子弹打死一人'],
              illustration: '画面',
            },
          ],
        },
      ],
    }),
    facts,
  )
  assert.deepEqual(cards[0]?.textLines, ['海湾战争时平均', '十万发子弹打死一人'])
})

test('rejects multi-fact panels and bad ordering, and repairs title line breaks from source text', () => {
  const facts = candidates(3)
  const single = (panel) => JSON.stringify({ pages: [{ layout: 'single', panels: [panel] }] })
  assert.throws(
    () =>
      parseFactCards(
        JSON.stringify({
          pages: [
            {
              layout: 'double',
              panels: [
                { factId: 'fact-2', lines: ['第2条金句'], illustration: '倒序' },
                { factId: 'fact-1', lines: ['第1条金句'], illustration: '倒序' },
              ],
            },
          ],
        }),
        facts,
      ),
    /factId 与事实顺序不一致/,
  )
  assert.throws(
    () =>
      parseFactCards(single({ factIds: ['fact-1', 'fact-2'], lines: ['第1条金句'], illustration: '多条事实' }), facts),
    /缺少 factId/,
  )
  assert.throws(
    () =>
      parseFactCards(
        JSON.stringify({
          pages: [
            {
              layout: 'single',
              panels: [
                { factId: 'fact-1', lines: ['第1条金句'], illustration: '多了一格' },
                { factId: 'fact-2', lines: ['第2条金句'], illustration: '多了一格' },
              ],
            },
          ],
        }),
        facts,
      ),
    /整页单格应有 1 格/,
  )
  assert.throws(
    () => parseFactCards(single({ factId: 'fact-1', lines: ['第1条金句'], illustration: '' }), [facts[0]]),
    /缺少画面描述/,
  )
  assert.throws(
    () => parseFactCards(single({ factId: 'fact-1', lines: ['第1条金句'], illustration: '少一条' }), facts),
    /漏掉 2 条事实/,
  )

  const longFact = [{ ...facts[0], text: '一二三四五六七八九十', lines: ['一二三四五六七八九十'] }]
  const repairedCount = parseFactCards(
    single({
      factId: 'fact-1',
      lines: ['一二三', '四五六', '七八九', '十'],
      illustration: '画面',
    }),
    longFact,
  )[0]
  assert.ok(repairedCount)
  assert.ok(repairedCount.textLines.length <= 3)
  assert.equal(repairedCount.textLines.join(''), '一二三四五六七八九十')

  const repairedPunctuation = parseFactCards(
    single({ factId: 'fact-1', lines: ['一二三四五', '，六七八九十'], illustration: '画面' }),
    [{ ...longFact[0], text: '一二三四五，六七八九十', lines: ['一二三四五，六七八九十'] }],
  )[0]
  assert.ok(repairedPunctuation)
  assert.ok(repairedPunctuation.textLines.every((line) => !/^[，,]/.test(line)))
  assert.equal(repairedPunctuation.textLines.join(''), '一二三四五，六七八九十')

  const fifteen = '一二三四五六七八九十一二三四五'
  const repairedLength = parseFactCards(single({ factId: 'fact-1', lines: [fifteen], illustration: '画面' }), [
    { ...facts[0], text: fifteen, lines: [fifteen] },
  ])[0]
  assert.ok(repairedLength)
  assert.ok(repairedLength.textLines.length <= 3)
  assert.ok(repairedLength.textLines.every((line) => Array.from(line).length <= 14))
  assert.equal(repairedLength.textLines.join(''), fifteen)

  // 28 字原文按 14/14 切分时第 15 字是冒号：自动改成 3 行，避免第二行以标点开头。
  const colonText = '甲乙丙丁戊己庚辛壬癸子丑寅卯：担心你晚上出门会不安全、操'
  const colonRepaired = parseFactCards(
    single({
      factId: 'fact-1',
      lines: ['甲乙丙丁戊己庚辛壬癸子丑寅卯', '：担心你晚上出门会不安全、操'],
      illustration: '画面',
    }),
    [{ ...facts[0], text: colonText, lines: [colonText] }],
  )[0]
  assert.ok(colonRepaired)
  assert.ok(colonRepaired.textLines.length <= 3)
  assert.ok(colonRepaired.textLines.every((line) => Array.from(line).length <= 14))
  assert.ok(colonRepaired.textLines.every((line) => !/^[，,。．.；;、：:！!？?…]/.test(line)))
  assert.equal(colonRepaired.textLines.join(''), colonText)

  // 模型重复写了一个行首冒号但正文一致：按原文重新折行，不因标点噪声失败。
  const extraColonRepaired = parseFactCards(
    single({
      factId: 'fact-1',
      lines: ['甲乙丙丁戊己庚辛壬癸子丑寅卯', '：：担心你晚上出门会不安全、操'],
      illustration: '画面',
    }),
    [{ ...facts[0], text: colonText, lines: [colonText] }],
  )[0]
  assert.ok(extraColonRepaired)
  assert.equal(extraColonRepaired.textLines.join(''), colonText)

  const fourLines = parseFactCards(
    single({ factId: 'fact-1', lines: ['一', '二', '三', '四'], illustration: '画面' }),
    [{ ...facts[0], text: '一二三四五', lines: ['一二三四五'] }],
  )[0]
  assert.ok(fourLines)
  assert.deepEqual(fourLines.textLines, ['一二三四五'])
  assert.equal(fourLines.textLines.join(''), '一二三四五')

  const leadingPunct = parseFactCards(single({ factId: 'fact-1', lines: ['。改写原文'], illustration: '画面' }), [
    facts[0],
  ])[0]
  assert.ok(leadingPunct)
  assert.equal(leadingPunct.textLines.join(''), facts[0].text)

  const altered = parseFactCards(single({ factId: 'fact-1', lines: ['改写了原文'], illustration: '画面' }), [
    facts[0],
  ])[0]
  assert.ok(altered)
  assert.equal(altered.textLines.join(''), facts[0].text)

  assert.throws(
    () =>
      parseFactCards(single({ factId: 'fact-1', lines: ['第1条金句。'], illustration: '画面' }), [
        { ...facts[0], text: '第1条金句。', lines: ['第1条金句。'] },
      ]),
    /行尾不能是句末标点/,
  )
})

test('repairs fact-4 title line breaks on page 2 double panel without changing source text', () => {
  const facts = candidates(4)
  const pages = [
    {
      layout: 'double',
      panels: [
        { factId: 'fact-1', lines: ['第1条金句'], illustration: '上格一' },
        { factId: 'fact-2', lines: ['第2条金句'], illustration: '下格一' },
      ],
    },
    {
      layout: 'double',
      panels: [
        { factId: 'fact-3', lines: ['第3条金句'], illustration: '上格二' },
        { factId: 'fact-4', lines: ['第4条金句漏了字'], illustration: '下格二' },
      ],
    },
  ]
  const cards = parseFactCards(JSON.stringify({ pages }), facts)
  const second = cards[1]
  assert.ok(second)
  assert.equal(second.structure.layout, '金句上下双格')
  assert.equal(second.structure.panelCount, 2)
  assert.equal(second.structure.panels[1]?.source?.factId, 'fact-4')
  assert.equal(second.textLines.join(''), facts[2].text + facts[3].text)
  const lastIndexes = second.structure.panels[1]?.textLineIndexes ?? []
  assert.ok(lastIndexes.length >= 1)
  assert.equal(lastIndexes.map((index) => second.textLines[index]).join(''), facts[3].text)
})

test('content layout modes follow parsed layout, force single, or allow double with trailing single', () => {
  const facts = candidates(3)
  const mixed = {
    pages: [
      {
        layout: 'double',
        panels: [
          { factId: 'fact-1', lines: ['第1条金句'], illustration: '上格' },
          { factId: 'fact-2', lines: ['第2条金句'], illustration: '下格' },
        ],
      },
      {
        layout: 'single',
        panels: [{ factId: 'fact-3', lines: ['第3条金句'], illustration: '整页' }],
      },
    ],
  }
  const followed = parseFactCards(JSON.stringify(mixed), facts, 'follow')
  assert.deepEqual(
    followed.map((card) => card.structure.layout),
    ['金句上下双格', '金句整页'],
  )
  assert.throws(() => parseFactCards(JSON.stringify(mixed), facts, 'single'), /当前只用单格/)
  const doubled = parseFactCards(JSON.stringify(mixed), facts, 'double')
  assert.deepEqual(
    doubled.map((card) => card.structure.layout),
    ['金句上下双格', '金句整页'],
  )
  assert.equal(doubled[0]?.structure.panelCount, 2)
  assert.equal(doubled[1]?.structure.panelCount, 1)

  const nonTrailingSingle = {
    pages: [
      { layout: 'single', panels: [{ factId: 'fact-1', lines: ['第1条金句'], illustration: '整页' }] },
      {
        layout: 'double',
        panels: [
          { factId: 'fact-2', lines: ['第2条金句'], illustration: '上格' },
          { factId: 'fact-3', lines: ['第3条金句'], illustration: '下格' },
        ],
      },
    ],
  }
  assert.throws(
    () => parseFactCards(JSON.stringify(nonTrailingSingle), facts, 'double'),
    /仅事实总数为奇数时最后一页可用单格/,
  )

  const allSingle = {
    pages: facts.map((fact) => ({
      layout: 'single',
      panels: [{ factId: fact.id, lines: [fact.text], illustration: '整页' }],
    })),
  }
  const singleCards = parseFactCards(JSON.stringify(allSingle), facts, 'single')
  assert.equal(singleCards.length, 3)
  assert.ok(singleCards.every((card) => card.structure.layout === '金句整页' && card.structure.panelCount === 1))
})

test('allows more than 34 facts and leaves delivery selection to the user', () => {
  const facts = candidates(51)
  const pages = []
  let cursor = 0
  let step = 0
  while (cursor < facts.length) {
    const remaining = facts.length - cursor
    const single = step % 3 === 0 || remaining === 1
    const take = single ? 1 : 2
    const chunk = facts.slice(cursor, cursor + take)
    pages.push({
      layout: single ? 'single' : 'double',
      panels: chunk.map((fact) => ({ factId: fact.id, lines: fact.lines, illustration: '画面' })),
    })
    cursor += take
    step += 1
  }
  const cards = parseFactCards(JSON.stringify({ pages }), facts)
  assert.ok(cards.length > 17)
  assert.equal(cards[0]?.structure.layout, '金句整页')
  assert.ok(cards.some((card, index) => index > 0 && index < cards.length - 1 && card.structure.layout === '金句整页'))
  assert.equal(cards.flatMap((card) => card.textLines).length, facts.flatMap((fact) => fact.lines).length)
})

test('limits huge infographic fact candidates while keeping every source image represented', () => {
  const all = Array.from({ length: 120 }, (_, index) => ({
    id: `fact-${index + 1}`,
    text: `第${index + 1}条事实`,
    lines: [`第${index + 1}条事实`],
    sourceImageIndexes: [index % 12],
    sourceSegmentIds: [],
  }))
  const limited = limitFactCandidates(all)
  assert.equal(limited.length, 32)
  assert.deepEqual(
    limited.map((fact) => fact.id),
    Array.from({ length: 32 }, (_, index) => `fact-${index + 1}`),
  )
  assert.equal(new Set(limited.map((fact) => fact.sourceImageIndexes[0])).size, 12)
})
