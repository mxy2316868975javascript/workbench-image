import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCoverAuditChecklist,
  buildCoverCast,
  buildCoverIllustrationPrompt,
  coverAuditGate,
  parseCoverAudit,
  styleFingerprintPrompt,
} from './cover-director.ts'
import { parseCoverSpec } from './cover-spec.ts'

function sampleSpec(overrides = {}) {
  return parseCoverSpec({
    aspectRatio: '3:4',
    background: '暖米白纸底',
    style: {
      artStyle: '扁平手绘',
      lineWork: '粗黑轮廓线',
      palette: ['暖米白', '朱红', '墨黑'],
      lighting: '柔和顶光',
      texture: '纸纹',
      mood: '温暖',
      detailFeatures: ['刺绣'],
    },
    texts: [
      {
        id: 'text-1',
        text: '行内人不会\n明说的64件事',
        role: 'title',
        box: { x: 0.1, y: 0.02, width: 0.8, height: 0.13 },
      },
    ],
    characters: [
      {
        id: 'char-1',
        name: '厨师',
        role: '厨师',
        description: '白色厨师服、高帽、手持锅铲',
        pose: '颠勺烹饪',
        props: ['锅铲'],
        mascot: '',
        box: { x: 0.1, y: 0.35, width: 0.25, height: 0.3 },
      },
      {
        id: 'char-2',
        name: '护士',
        role: '护士',
        description: '浅蓝护士服、听诊器',
        pose: '查看仪器',
        props: ['听诊器'],
        mascot: '',
        box: { x: 0.5, y: 0.35, width: 0.25, height: 0.3 },
      },
    ],
    elements: [
      {
        id: 'el-1',
        kind: 'prop',
        label: '平底锅',
        description: '黑色平底锅',
        box: { x: 0.1, y: 0.6, width: 0.2, height: 0.2 },
      },
    ],
    ...overrides,
  })
}

test('buildCoverCast is deterministic, changes across seeds, and preserves source descriptions/props', () => {
  const spec = sampleSpec({
    characters: Array.from({ length: 6 }, (_, index) => ({
      id: `char-${index + 1}`,
      name: `职业${index + 1}`,
      role: index === 0 ? '厨师' : `角色${index + 1}`,
      description: `原角色服装描述${index + 1}`,
      pose: '工作',
      props: ['道具'],
      mascot: '',
      box: { x: 0.05 + (index % 3) * 0.3, y: 0.3 + Math.floor(index / 3) * 0.25, width: 0.25, height: 0.22 },
    })),
  })
  const first = buildCoverCast(spec, 42)
  const repeat = buildCoverCast(spec, 42)
  const other = buildCoverCast(spec, 43)
  assert.equal(first.characters.length, 6)
  assert.deepEqual(first, repeat)
  assert.notDeepEqual(
    first.characters.map((item) => `${item.appearance}|${item.expression}`),
    other.characters.map((item) => `${item.appearance}|${item.expression}`),
  )
  assert.ok(first.characters[0]?.outfit.includes('原角色服装描述1'))
  assert.equal(first.characters[0]?.role, '厨师')
  assert.deepEqual(first.characters[0]?.props, ['道具'])
  assert.equal(first.world, '现代都市生活')
})

test('illustration prompt enumerates characters/elements and uses default or custom cover style', () => {
  const spec = sampleSpec()
  const cast = buildCoverCast(spec, 7)
  const prompt = buildCoverIllustrationPrompt(spec, cast)
  assert.ok(prompt.includes('共 2 个角色，一个都不能少'))
  assert.ok(prompt.includes('共 1 项，一个都不能少'))
  assert.ok(prompt.includes('白板厨师服') || prompt.includes('白色厨师服'))
  assert.ok(prompt.includes('不要把骨架里的框线'))
  assert.ok(prompt.includes('顶部留白区'))
  assert.ok(prompt.includes('画面任何位置都绝对不能出现任何中文、英文、数字、伪文字、书法字、标题、标签'))
  assert.ok(!prompt.includes('顶部主标题'))
  assert.ok(!prompt.includes('主标题下方'))
  assert.ok(!prompt.includes('typographyNotes'))
  assert.ok(prompt.includes('参考图风格：暖米白纸底'))
  assert.ok(prompt.includes('粗黑闭合轮廓线的手绘扁平风格'))
  assert.ok(prompt.includes('不要画竖排标签、角色名牌、文字卡片'))
  assert.ok(prompt.includes('可保留的内容细节'))
  assert.ok(!prompt.includes('用户画风补充'))
  const custom = buildCoverIllustrationPrompt(spec, cast, '复古水彩绘本风格')
  assert.ok(custom.includes('用户画风补充'))
  assert.ok(custom.includes('复古水彩绘本风格'))
})

test('style fingerprint ignores conflicting source style fields', () => {
  const base = sampleSpec()
  const spec = {
    ...base,
    style: {
      ...base.style,
      artStyle: '古风工笔厚涂',
      primary: '古风工笔细线加厚涂水彩',
      fingerprint: {
        ...base.style.fingerprint,
        mediumRender: '厚涂水彩',
        brushTexture: '水彩晕染',
        postProcessing: '做旧',
      },
    },
  }
  const prompt = styleFingerprintPrompt(spec)
  assert.ok(prompt.includes('参考图风格：暖米白纸底'))
  assert.ok(!prompt.includes('古风工笔细线加厚涂水彩'))
  assert.ok(!prompt.includes('主画风方向'))
  assert.ok(!prompt.includes('媒介与渲染'))
})

test('audit parsing preserves missing items and marks failed audits', () => {
  const passed = parseCoverAudit({ passed: true, missing: [], issues: [] })
  assert.equal(passed.matched, true)
  const advisory = parseCoverAudit({ passed: false, missing: [], issues: ['发色略偏紫'] })
  assert.equal(advisory.matched, true)
  assert.deepEqual(advisory.issues, ['发色略偏紫'])
  const failed = parseCoverAudit({
    passed: false,
    missing: [{ id: 'char-3', label: '角色3', reason: '角色缺失' }],
    issues: [],
  })
  assert.equal(failed.matched, false)
  assert.match(coverAuditGate(failed), /角色缺失/)
})

test('buildCoverIllustrationPrompt inserts LLM rewrite while keeping hard constraints', () => {
  const spec = sampleSpec()
  const cast = buildCoverCast(spec, 7)
  const prompt = buildCoverIllustrationPrompt(spec, cast, undefined, ['行内人不会明说的64件事'], {
    scene: '厨师在左侧颠勺，右侧是护士和仪器，前景放平底锅。',
    fixes: ['补齐厨师角色并保留角色数量 2 个', '补齐元素 1 平底锅'],
  })
  assert.ok(prompt.includes('画面重写方案（优先落实'))
  assert.ok(prompt.includes('厨师在左侧颠勺'))
  assert.ok(prompt.includes('本次重绘修正重点（必须逐项落实'))
  assert.ok(prompt.includes('补齐厨师角色'))
  assert.ok(prompt.includes('最高优先级硬性要求'))
  assert.ok(prompt.includes('共 2 个角色，一个都不能少'))
  assert.ok(prompt.includes('共 1 项，一个都不能少'))
  assert.ok(!prompt.includes('行内人不会明说的64件事'))
})

test('stripCoverCopy removes title text and quoted fragments from free-text fields', () => {
  const spec = sampleSpec()
  const prompt = buildCoverIllustrationPrompt(spec, buildCoverCast(spec, 7), undefined, ['行内人不会', '明说的64件事'])
  assert.ok(!prompt.includes('行内人不会'))
  assert.ok(!prompt.includes('明说的64件事'))
  assert.ok(prompt.includes('最高优先级硬性要求'))
  assert.ok(prompt.includes('顶部留白区'))
  assert.ok(!prompt.includes('顶部主标题'))
})

test('illustration prompt strips leaked title copy from anchors, zones and typography notes', () => {
  const spec = sampleSpec({
    background: '顶部主标题「行内人不会明说的64件事」居中，暖米白纸底',
    visualAnchors: ['顶部主标题「行内人不会明说的64件事」占顶部 12%', '厨师位于画面中下部'],
    typographyNotes: '主标题粗黑书法字写「行内人不会明说的64件事」',
    sceneRelations: ['标题「明说的64件事」下方是明说的64件事场景'],
    zones: [
      {
        id: 'z1',
        label: '主标题「行内人不会明说的64件事」',
        description: '顶部放行内人不会明说的64件事',
        box: { x: 0.1, y: 0.02, width: 0.8, height: 0.13 },
      },
    ],
  })
  const prompt = buildCoverIllustrationPrompt(spec, buildCoverCast(spec, 7))
  assert.ok(!prompt.includes('行内人不会'))
  assert.ok(!prompt.includes('明说的64件事'))
  assert.ok(!prompt.includes('typographyNotes'))
  assert.ok(!prompt.includes('粗黑书法字写'))
  assert.ok(prompt.includes('厨师位于画面中下部'))
})

test('cover audit checklist treats any text pollution as forbidden copy', () => {
  const spec = sampleSpec()
  const checklist = buildCoverAuditChecklist({
    spec,
    cast: buildCoverCast(spec, 7),
    styleNote: '',
    forbiddenCopy: ['旧版副标题'],
  })
  assert.ok(checklist.includes('纯插画底图'))
  assert.ok(checklist.includes('必须完全无任何文字'))
  assert.ok(checklist.includes('行内人不会'))
  assert.ok(checklist.includes('明说的64件事'))
  assert.ok(checklist.includes('旧版副标题'))
})

test('coverAuditGate blocks missing audit and failed text/element audits', () => {
  assert.match(coverAuditGate(null), /审核未完成/)
  const passed = parseCoverAudit({ passed: true, missing: [], issues: [] })
  assert.equal(coverAuditGate(passed), '')
  const textFailed = parseCoverAudit({
    passed: false,
    missing: [{ id: 'text', label: '文字污染', reason: '顶部出现主标题文字' }],
    issues: [],
  })
  assert.match(coverAuditGate(textFailed), /未通过/)
  assert.match(coverAuditGate(textFailed), /顶部出现主标题文字/)
})
