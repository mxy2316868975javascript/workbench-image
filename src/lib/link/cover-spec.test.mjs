import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyCoverSpecCopy,
  buildCoverVisualSpec,
  coverCopyTexts,
  parseCoverSpec,
  resolveCoverSpecOnRun,
  sanitizeCoverSpec,
} from './cover-spec.ts'

function rawSpec() {
  return {
    aspectRatio: '3:4',
    background: '暖米白旧纸底',
    style: {
      artStyle: '古风工笔游戏立绘',
      lineWork: '细墨线',
      palette: ['墨黑', '朱红', '藏蓝'],
      lighting: '柔和顶光',
      texture: '纸纹',
      mood: '精致',
      detailFeatures: ['刺绣', '金属甲片'],
    },
    zones: [{ id: 'z1', label: '标题区', description: '顶部标题', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.12 } }],
    texts: [
      { id: 't1', text: '12星座第一名', role: 'title', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.1 } },
      { id: 't2', text: '作者：万物图鉴', role: 'watermark', box: { x: 0.4, y: 0.15, width: 0.2, height: 0.03 } },
      { id: 't-sub', text: '旧版副标题', role: 'subtitle', box: { x: 0.2, y: 0.13, width: 0.6, height: 0.03 } },
      {
        id: 't3',
        text: '白羊座',
        role: 'label',
        box: { x: 0.1, y: 0.25, width: 0.08, height: 0.2 },
        orientation: 'vertical',
      },
      {
        id: 't4',
        text: '金牛座',
        role: 'label',
        box: { x: 0.85, y: 0.25, width: 0.08, height: 0.2 },
        orientation: 'vertical',
      },
    ],
    characters: Array.from({ length: 12 }, (_, index) => ({
      id: `char-${index + 1}`,
      name: `角色${index + 1}`,
      role: `星座主角${index + 1}`,
      description: '古风人物',
      pose: '站立',
      props: ['长枪'],
      mascot: '小羊',
      box: { x: 0.05 + (index % 4) * 0.22, y: 0.2 + Math.floor(index / 4) * 0.22, width: 0.2, height: 0.2 },
    })),
    elements: Array.from({ length: 12 }, (_, index) => ({
      id: `el-${index + 1}`,
      kind: 'prop',
      label: `元素${index + 1}`,
      description: '道具描述',
      box: { x: 0.2, y: 0.2, width: 0.1, height: 0.1 },
    })),
    richnessTargets: ['细节比原图丰富'],
    qualityGaps: ['不要漏人'],
  }
}

test('parses full cover spec, keeps all 12 characters and elements, drops author watermark and labels', () => {
  const spec = parseCoverSpec(rawSpec(), { authorTerms: ['万物图鉴'] })
  assert.equal(spec.characters.length, 12)
  assert.equal(spec.elements.length, 12)
  assert.equal(spec.texts.length, 1)
  assert.ok(!spec.texts.some((item) => item.text.includes('万物图鉴')))
  assert.ok(!spec.texts.some((item) => item.role === 'label'))
  assert.deepEqual(spec.style.palette, ['墨黑', '朱红', '藏蓝'])
})

test('clamps out-of-bounds boxes and rejects empty specs', () => {
  const raw = rawSpec()
  raw.characters[0].box = { x: 0.95, y: 0.9, width: 0.4, height: 0.5 }
  const spec = parseCoverSpec(raw)
  const box = spec.characters[0]?.box
  assert.ok(box)
  assert.ok(box.x + box.width <= 1.0001)
  assert.ok(box.y + box.height <= 1.0001)
  assert.equal(sanitizeCoverSpec({ nope: true }), null)
})

test('applyCoverSpecCopy replaces title copy and never reintroduces subtitle or labels', () => {
  const spec = parseCoverSpec(rawSpec())
  assert.ok(!spec.texts.some((item) => item.role === 'subtitle'))
  const next = applyCoverSpecCopy(spec, [
    { role: 'title', text: '新标题', fromSource: false },
    { role: 'subtitle', text: '新副标题', fromSource: false },
  ])
  assert.equal(next.texts.find((item) => item.id === 't1')?.text, '新标题')
  assert.equal(next.texts.filter((item) => item.role === 'label').length, 0)
  assert.ok(!next.texts.some((item) => item.role === 'subtitle'))
  assert.deepEqual(coverCopyTexts(next), ['新标题'])
})

test('visual spec keeps only the main title while copy list retains forbidden copy', () => {
  const spec = parseCoverSpec({
    ...rawSpec(),
    texts: [
      { id: 't1', text: '主标题', role: 'title', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.1 } },
      { id: 't2', text: '系列名', role: 'series', box: { x: 0.3, y: 0.13, width: 0.4, height: 0.03 } },
      { id: 't3', text: '旧副标题', role: 'subtitle', box: { x: 0.3, y: 0.17, width: 0.4, height: 0.03 } },
      { id: 't4', text: '第一期', role: 'badge', box: { x: 0.3, y: 0.21, width: 0.2, height: 0.03 } },
    ],
  })
  const visual = buildCoverVisualSpec(spec)
  assert.deepEqual(
    visual.texts.map((text) => `${text.role}:${text.text}`),
    ['title:主标题'],
  )
  assert.deepEqual(coverCopyTexts(spec), ['主标题', '系列名', '第一期'])
})

test('parses 12-dimension analysis, visual anchors, content relations and 10-dim style fingerprint', () => {
  const raw = rawSpec()
  raw.analysis = {
    purpose: '插画海报',
    medium: '古风厚涂插画',
    subjectTypes: ['多人物', '文字海报'],
    composition: '竖版3:4，中央星盘，12人物环绕',
    camera: '平视全景',
    lighting: '暖色顶光与冷色星盘对比',
    color: '旧纸米黄、藏蓝、朱红、松绿、鎏金',
    materials: '旧羊皮纸、丝绸、金属甲片',
    depth: '前景人物、中景星盘、背景祥云',
    contentMood: '古风奇幻、丰盛神秘',
    postQuality: '做旧纸纹、水彩晕染、清晰线稿',
  }
  raw.visualAnchors = ['中央深蓝星盘占画面中心约六成', '12个人物环绕星盘并叠压圆盘边缘', '四角红色古印与旧纸暗角']
  raw.sceneRelations = ['人物站在星盘前沿并遮挡圆盘边缘', '祥云位于四角背景层']
  raw.typographyNotes = '标题粗黑宋体居中，星座名竖排黑字带浅色描边'
  raw.qualityNotes = ['旧纸纤维与水渍', '水彩晕染边缘']
  raw.negativeHints = ['不要白底卡片', '不要紫色emoji符号']
  raw.style = {
    ...raw.style,
    primary: '古风工笔细线加厚涂水彩',
    supporting: ['水彩晕染', '旧纸做旧'],
    fingerprint: {
      mediumRender: '手绘古风插画，细线稿加厚涂与水彩晕染',
      lineSystem: '深墨色细线稿，人物外轮廓略粗，衣纹发丝线细密',
      shapeLanguage: '人物修长，服饰层叠，轮廓流畅',
      shading: '赛璐璐与厚涂结合，柔和阴影，局部高光',
      colorGrammar: '低饱和传统中国色，朱红松绿点缀在藏蓝星盘上',
      brushTexture: '旧纸纤维、水彩晕染、做旧暗角',
      detailAllocation: '脸部、发饰、服饰纹样细节密度最高',
      lightMood: '暖纸底与冷星盘对比，人物边缘柔和轮廓光',
      compositionRhythm: '中央圆形星盘，人物环绕，外围装饰平衡',
      postProcessing: '轻微颗粒、做旧纸面、保留线稿锐度',
    },
  }
  const spec = parseCoverSpec(raw)
  assert.equal(spec.analysis.purpose, '插画海报')
  assert.equal(spec.analysis.medium, '古风厚涂插画')
  assert.deepEqual(spec.visualAnchors, raw.visualAnchors)
  assert.deepEqual(spec.sceneRelations, raw.sceneRelations)
  assert.equal(spec.style.primary, '古风工笔细线加厚涂水彩')
  assert.deepEqual(spec.style.supporting, ['水彩晕染', '旧纸做旧'])
  assert.equal(spec.style.fingerprint.lineSystem, '深墨色细线稿，人物外轮廓略粗，衣纹发丝线细密')
  assert.equal(spec.style.fingerprint.postProcessing, '轻微颗粒、做旧纸面、保留线稿锐度')
  assert.equal(spec.typographyNotes, '标题粗黑宋体居中，星座名竖排黑字带浅色描边')
  assert.deepEqual(spec.negativeHints, ['不要白底卡片', '不要紫色emoji符号'])
})

test('resolveCoverSpecOnRun keeps the previous spec when a rerun fails', () => {
  const previous = parseCoverSpec(rawSpec())
  const produced = parseCoverSpec(rawSpec())
  assert.equal(resolveCoverSpecOnRun(previous, null), previous)
  assert.equal(resolveCoverSpecOnRun(previous, produced), produced)
  assert.equal(resolveCoverSpecOnRun(null, null), null)
})

test('legacy specs without analysis/fingerprint get safe non-empty fallbacks', () => {
  const spec = parseCoverSpec(rawSpec())
  assert.ok(spec.visualAnchors.length >= 1)
  assert.ok(spec.analysis.purpose.length > 0)
  assert.ok(spec.style.fingerprint.mediumRender.length > 0)
  assert.ok(spec.style.fingerprint.colorGrammar.length > 0)
  assert.ok(spec.style.primary.length > 0)
})

test('applyCoverSpecCopy collapses split title lines into one multiline title and keeps both lines', () => {
  const raw = rawSpec()
  raw.texts = [
    { id: 't1a', text: '行内人不会', role: 'title', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.1 } },
    { id: 't1b', text: '明说的64件事', role: 'title', box: { x: 0.1, y: 0.12, width: 0.8, height: 0.1 } },
    { id: 't2', text: '内行看门道 外行看热闹', role: 'subtitle', box: { x: 0.15, y: 0.25, width: 0.7, height: 0.04 } },
  ]
  const spec = parseCoverSpec(raw)
  const next = applyCoverSpecCopy(spec, [
    { role: 'title', text: '行内人不会\n明说的64件事', fromSource: false },
    { role: 'subtitle', text: '内行看门道 外行看热闹', fromSource: false },
  ])
  const titles = next.texts.filter((item) => item.role === 'title')
  assert.equal(titles.length, 1)
  assert.equal(titles[0]?.text, '行内人不会\n明说的64件事')
  assert.ok((titles[0]?.box.height ?? 0) >= 0.19)
})
