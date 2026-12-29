import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  adaptLimbLimitedText,
  buildPanelBriefContexts,
  fallbackBriefs,
  fallbackPanelBrief,
  findFingerGestureConflicts,
  findFingerGestureWords,
  isLimbLimitedCharacter,
  normalizePanelBrief,
  parsePanelBriefs,
  validatePanelBriefs,
} = await import('./briefs.ts')

const panels = [
  { index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' },
  { index: 1, top: '上格二', bottom: '下格二' },
]

test('旧草稿的字符串分镜迁移成 description', () => {
  const brief = normalizePanelBrief('  海豚站在木桌前  ')
  assert.deepEqual(brief, {
    description: '海豚站在木桌前',
    expression: '',
    action: '',
    gesture: '',
    shot: '',
    staging: '',
  })
})

test('新分镜对象保留景别与造型字段并去掉空白', () => {
  const brief = normalizePanelBrief({
    description: ' 角色摊开书页 ',
    expression: ' 笃定 ',
    action: ' 举手 ',
    gesture: ' 指向上方 ',
    shot: ' 全身侧身 ',
    staging: ' 戴潜水镜，旁边一只小海星，纸尿裤印花清晰 ',
    extra: '忽略',
  })
  assert.deepEqual(brief, {
    description: '角色摊开书页',
    expression: '笃定',
    action: '举手',
    gesture: '指向上方',
    shot: '全身侧身',
    staging: '戴潜水镜，旁边一只小海星，纸尿裤印花清晰',
  })
})

test('空值或非法值回退到默认分镜', () => {
  assert.deepEqual(normalizePanelBrief(null), fallbackPanelBrief())
  assert.deepEqual(normalizePanelBrief({}), fallbackPanelBrief())
  assert.deepEqual(normalizePanelBrief(['x']), fallbackPanelBrief())
})

test('解析模型返回的分镜数组并补齐缺项', () => {
  const raw = JSON.stringify([
    {
      index: 0,
      top: { description: '上格画面', expression: '惊讶', action: '后退一步', gesture: '捂嘴' },
      bottom: { description: '下格画面', expression: '笃定', action: '摊手', gesture: '握拳' },
    },
  ])
  const briefs = parsePanelBriefs(raw, panels)
  assert.equal(briefs.length, 2)
  assert.equal(briefs[0]?.top.expression, '惊讶')
  assert.equal(briefs[0]?.bottom.gesture, '握拳')
  assert.deepEqual(briefs[1]?.top, fallbackPanelBrief())
})

test('兼容 items 包装与旧版字符串字段', () => {
  const raw = `\`\`\`json
{"items":[{"index":1,"top":"旧上格","bottom":{"description":"新下格","expression":"平静","action":"坐着","gesture":"托腮"}}]}
\`\`\``
  const briefs = parsePanelBriefs(raw, panels)
  assert.equal(briefs[1]?.top.description, '旧上格')
  assert.equal(briefs[1]?.top.expression, '')
  assert.equal(briefs[1]?.bottom.gesture, '托腮')
})

test('兜底分镜覆盖所有图片并带景别与造型默认值', () => {
  const briefs = fallbackBriefs(panels)
  assert.equal(briefs.length, 2)
  assert.ok(briefs.every((item) => item.top.description && item.bottom.gesture))
  assert.ok(briefs.every((item) => item.top.shot && item.bottom.staging))
})

test('分镜校验：相邻景别重复与连续三格造型完全相同会被识别', () => {
  const repeatedShot = [
    {
      index: 0,
      top: {
        shot: '全身正面',
        staging: '无额外配饰',
        description: '角色站在窗边看向外面的雨',
        expression: '眉头微皱',
        action: '侧身面向左侧窗台，上身前倾',
        gesture: '前肢抵住窗框',
      },
      bottom: {
        shot: '全身正面',
        staging: '戴围巾',
        description: '角色蹲在门口整理贝壳',
        expression: '嘴角上扬',
        action: '蹲下身体面向门口',
        gesture: '前肢环抱贝壳',
      },
    },
  ]
  const shotIssues = validatePanelBriefs(repeatedShot)
  assert.equal(shotIssues.ok, false)
  assert.equal(shotIssues.repeatedShots.length, 1)
  assert.ok(shotIssues.messages.some((message) => message.includes('景别/视角重复')))

  const sameStaging = Array.from({ length: 2 }, (_, imageIndex) => ({
    index: imageIndex,
    top: {
      shot: imageIndex === 0 ? '全身正面' : '半身特写',
      staging: '无额外配饰',
      description: `第${imageIndex + 1}张上格在窗边看雨`,
      expression: '眼睛看向窗外',
      action: '身体前倾靠近窗台',
      gesture: '前肢指向窗外',
    },
    bottom: {
      shot: imageIndex === 0 ? '半身特写' : '全身侧身',
      staging: '无额外配饰',
      description: `第${imageIndex + 1}张下格坐在桌边`,
      expression: '嘴角抿紧',
      action: '侧身坐在木椅上',
      gesture: '前肢放在桌面',
    },
  }))
  const stagingIssues = validatePanelBriefs(sameStaging)
  assert.equal(stagingIssues.ok, false)
  assert.ok(stagingIssues.repeatedStagings.some((item) => item.panels.length >= 3))
  assert.ok(stagingIssues.messages.some((message) => message.includes('造型/配角完全相同')))
})

test('兜底分镜使用可画面部细节和肢体无关手势，不再出现手指类词', () => {
  const brief = fallbackPanelBrief()
  assert.match(brief.expression, /眉|眼|嘴角|视线|头/)
  assert.match(brief.action, /身体|前倾|前肢/)
  assert.doesNotMatch(`${brief.action} ${brief.gesture}`, /手指|托腮|握笔|按住|按纸角|握拳|摊手|比数字|捂脸|合十/)
  assert.deepEqual(findFingerGestureConflicts(fallbackBriefs(panels)), [])
})

test('肢体识别：无手指 / 鳍状手角色命中，普通人类角色不命中', () => {
  assert.equal(isLimbLimitedCharacter('豚啵啵\n物种：拟人 · Q 版海豚宝宝\n标志物：无指鳍状小手'), true)
  assert.equal(isLimbLimitedCharacter('无手指'), true)
  assert.equal(isLimbLimitedCharacter('阿团\n物种：人类 · Q 版古风少女\n比例：约 2.5 头身'), false)
  assert.equal(isLimbLimitedCharacter(''), false)
})

test('手势冲突检测：找出依赖手指的手势与对应图片/面板', () => {
  const briefs = [
    {
      index: 0,
      top: {
        description: '角色站在奇珍柜前',
        expression: '眉头微皱',
        action: '站在奇珍柜前，微微俯身端详柜内物件',
        gesture: '一手轻托下巴，另一手悬在柜门边',
      },
      bottom: {
        description: '角色伏在木桌前',
        expression: '眼睛看向纸面',
        action: '伏在木桌前，低头在羊皮纸上书写',
        gesture: '一手握羽毛笔，另一手按住纸角',
      },
    },
    {
      index: 1,
      top: {
        description: '角色侧身面向柜子',
        expression: '眼睛看向左下方、嘴角平直',
        action: '身体侧向左侧并前倾，前肢伸向沙漏',
        gesture: '靠近道具一侧的前肢抬起并指向沙漏',
      },
      bottom: {
        description: '角色转身看向窗口',
        expression: '眉头舒展、嘴角上扬',
        action: '侧身贴近窗口，重心前移',
        gesture: '双前肢环抱木匣',
      },
    },
  ]
  const conflicts = findFingerGestureConflicts(briefs)
  assert.equal(conflicts.length, 2)
  assert.equal(conflicts[0].index, 0)
  assert.equal(conflicts[0].panel, 'top')
  assert.ok(conflicts[0].words.includes('托下巴'))
  assert.ok(conflicts[0].words.includes('一手'))
  assert.equal(conflicts[1].panel, 'bottom')
  assert.ok(conflicts[1].words.some((word) => word.startsWith('握')))
  assert.ok(conflicts[1].words.includes('按住'))
  assert.equal(
    conflicts.some((item) => item.index === 1),
    false,
  )
})

test('跨图上下文包含上一张下格与下一张上格', () => {
  const contexts = buildPanelBriefContexts(panels)
  assert.ok(contexts.includes('#1'))
  assert.ok(contexts.includes('上一张下格（仅用于理解上下文）：（无）'))
  assert.ok(contexts.includes('下一张上格（仅用于理解上下文）：上格二'))
  assert.ok(contexts.includes('上一张下格（仅用于理解上下文）：只要你把该做的事情做了'))
  assert.ok(contexts.includes('下一张上格（仅用于理解上下文）：（无）'))
})

test('分镜校验：重复描述被识别并给出图片编号', () => {
  const duplicated = {
    description: '角色站在画面中央，四周环绕铜版画风格的闭合书本、锁住的木匣、沙漏与细线，书页和卷轴从四周向角色聚拢。',
    expression: '眉头微皱',
    action: '侧身面向左侧书本，上身前倾约20°',
    gesture: '靠近书本一侧的前肢抬起并指向书脊',
  }
  const briefs = Array.from({ length: 4 }, (_, index) => ({
    index,
    top:
      index === 0
        ? duplicated
        : { ...duplicated, description: `第${index + 1}张独有场景描述：角色站在断桥边，手里举着一盏灯。` },
    bottom: { ...duplicated, description: `第${index + 1}张下格独有描述：角色蹲在窗边看向外面的雨。` },
  }))
  const issues = validatePanelBriefs(briefs)
  assert.equal(issues.ok, false)
  assert.ok(issues.duplicateGroups.some((group) => group.images.includes(0) && group.images.length >= 2))
  assert.ok(issues.messages.some((message) => message.includes('分镜重复')))
})

test('分镜校验：复古填料道具高频覆盖被判过载，唯一且道具丰富时通过', () => {
  const filler = Array.from({ length: 8 }, (_, index) => ({
    index,
    top: {
      description: `第${index + 1}张专属场景：角色站在沙漏旁，周围散落怀表与齿轮。`,
      expression: '眉头微皱',
      action: `第${index + 1}次身体前倾看向沙漏`,
      gesture: '前肢指向沙漏',
    },
    bottom: {
      description: `第${index + 1}张下格：角色抱着书本走过第${index + 1}座不同的桥。`,
      expression: '眼睛看向前方',
      action: '侧身迈步向前',
      gesture: '前肢向前伸出',
    },
  }))
  const issues = validatePanelBriefs(filler)
  assert.equal(issues.ok, false)
  assert.ok(issues.overusedProps.some((item) => item.prop === '沙漏' && item.count === 8))
  assert.ok(issues.messages.some((message) => message.includes('道具重复过多')))

  const unique = Array.from({ length: 4 }, (_, index) => ({
    index,
    top: {
      description: `第${index + 1}张专属场景：${['半开的木门', '断裂的木桥', '倾斜的水渠', '亮着灯的窗'][index]}旁，角色做出不同动作。`,
      expression: '眉头微皱',
      action: ['侧身面向左侧木门并前倾', '背对窗口向后退半步', '蹲在水渠边向前探身', '仰头看向右上方的灯'][index],
      gesture: ['前肢抵住门板边缘', '双前肢向后撑住栏杆', '一侧前肢伸进水面', '前肢抬起遮住额头'][index],
    },
    bottom: {
      description: `第${index + 1}张下格：角色在${['清晨', '午后', '黄昏', '夜晚'][index]}的院子里整理不同的物件。`,
      expression: '眼睛看向手中物件',
      action: ['弯腰俯身整理花盆', '侧身擦拭窗台', '蹲下系紧布袋', '抬手把书放回架上'][index],
      gesture: ['前肢扶住花盆边缘', '前肢按住抹布擦过窗沿', '双前肢拉住布袋绳结', '前肢托住书脊推入书架'][index],
    },
  }))
  const clean = validatePanelBriefs(unique)
  assert.equal(clean.ok, true)
  assert.deepEqual(clean.warnings ?? clean.messages, [])
})

test('手指手势词检测与封面肢体文本适配', () => {
  assert.deepEqual(findFingerGestureWords('摊手，掌心朝上，像在问'), ['摊手', '掌心'])
  assert.equal(findFingerGestureWords('前肢抬起指向标题').length, 0)
  const adapted = adaptLimbLimitedText('一只手伸向旁边漂浮的沙漏；摊手，掌心朝上，像在问')
  assert.equal(/一只手/.test(adapted), false)
  assert.equal(/摊手/.test(adapted), false)
  assert.equal(/掌心/.test(adapted), false)
  assert.ok(adapted.includes('前肢'))
  assert.equal(/前肢前肢/.test(adaptLimbLimitedText('一只前肢按住橡皮，另一只前肢握住杯柄')), false)
  assert.equal(adaptLimbLimitedText('一只前肢按住橡皮'), '一只前肢压住橡皮')
})
