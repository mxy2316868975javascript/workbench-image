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
  mergeBrief,
  normalizePanelBrief,
  parsePanelBriefs,
  scorePanelBrief,
  validatePanelBriefs,
  buildBriefPrompt,
  buildRepairPrompt,
} = await import('./briefs.ts')
const { fallbackSeriesPlan } = await import('./series-plan.ts')

const panels = [
  { index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' },
  { index: 1, top: '上格二', bottom: '下格二' },
]

const emptyShape = {
  expression: '',
  action: '',
  gesture: '',
  shot: '',
  staging: '',
  scene: '',
  landmark: '',
  foreground: '',
  lighting: '',
  layers: '',
  emotionBeat: '',
  storyAction: '',
  props: [],
  characterChange: '',
  companion: '',
  composition: '',
  backgroundDetails: [],
  palette: '',
}

test('旧草稿的字符串分镜迁移成 description 并标记 legacy', () => {
  const brief = normalizePanelBrief('  海豚站在木桌前  ')
  assert.deepEqual(brief, {
    description: '海豚站在木桌前',
    ...emptyShape,
    legacy: true,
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
    scene: '',
    landmark: '',
    foreground: '',
    lighting: '',
    layers: '',
    emotionBeat: '',
    storyAction: '',
    props: [],
    characterChange: '',
    companion: '',
    composition: '',
    backgroundDetails: [],
    palette: '',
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
  assert.equal(briefs[1]?.top.legacy, true)
  assert.equal(briefs[1]?.bottom.gesture, '托腮')
})

test('兜底分镜覆盖所有图片并带构图、背景陈设、色彩与结构化道具', () => {
  const briefs = fallbackBriefs(panels)
  assert.equal(briefs.length, 2)
  assert.ok(briefs.every((item) => item.top.description && item.bottom.gesture))
  assert.ok(briefs.every((item) => item.top.shot && item.bottom.staging))
  assert.ok(briefs.every((item) => item.top.scene && item.bottom.lighting && item.top.composition))
  assert.ok(briefs.every((item) => item.top.backgroundDetails.length === 2 && item.top.palette))
  assert.ok(briefs.every((item) => item.top.props.length === 2 && item.top.props[0].position))
})

test('兜底分镜通过导演字段校验且上下格无冲突', () => {
  const plan = fallbackSeriesPlan(panels)
  const issues = validatePanelBriefs(fallbackBriefs(panels), {
    enforceRichness: true,
    enforceDirectorFields: true,
    seriesPalette: plan.palette,
  })
  assert.equal(issues.ok, true, issues.messages.join('；'))
  assert.equal(issues.sameCardConflicts.length, 0)
  assert.ok(Object.values(issues.panelScores).every((item) => item.score >= 80))
})

test('新分镜字段保留 scene/lighting/layers 并去掉空白', () => {
  const brief = normalizePanelBrief({
    description: '角色站在窗边',
    scene: ' 旧木窗边的小书桌 ',
    lighting: ' 左侧暖黄侧光 ',
    layers: ' 前景桌沿遮挡，中景角色，背景窗棂 ',
  })
  assert.equal(brief.scene, '旧木窗边的小书桌')
  assert.equal(brief.lighting, '左侧暖黄侧光')
  assert.equal(brief.layers, '前景桌沿遮挡，中景角色，背景窗棂')
})

test('丰富度校验：缺少场景/光影/层次、重复场景与光影会被识别', () => {
  const sparse = [
    {
      index: 0,
      top: normalizePanelBrief({ description: '旧草稿分镜', expression: '平静', action: '站着', gesture: '抬手' }),
      bottom: normalizePanelBrief({
        description: '旧草稿下格分镜',
        expression: '平静',
        action: '坐着',
        gesture: '放手',
      }),
    },
  ]
  const sparseIssues = validatePanelBriefs(sparse, { enforceRichness: true })
  assert.equal(sparseIssues.ok, false)
  assert.equal(sparseIssues.sparsePanels.length, 2)
  assert.ok(
    sparseIssues.messages.some((message) => message.includes('分镜单薄') && message.includes('scene 缺失或过短')),
  )
  // 旧草稿全为空且未强制时不应误报
  assert.equal(validatePanelBriefs(sparse).sparsePanels.length, 0)

  const rich = (scene, lighting, layers) => ({
    description: '角色侧身站在木窗前，前肢拨开窗帘并指向桌上的陶罐，桌面散落几片干叶，窗外透进雨后的亮光。',
    expression: '眉头微皱、眼睛看向左下方、嘴角平直、头部微低',
    action: '侧身面向左侧木窗，上身前倾约 30°，前肢伸向窗帘',
    gesture: '靠近木窗一侧的前肢抬起并指向桌上陶罐',
    shot: '全身侧身',
    staging: '围巾沾着水珠，桌角蹲着一只小青蛙',
    scene,
    lighting,
    layers,
  })
  const repeated = [
    {
      index: 0,
      top: rich(
        '旧木窗边的小书桌，桌面上摆着陶罐与干叶',
        '左侧暖黄侧光为主光，道具投下朝右长影',
        '前景桌沿虚化遮挡，中景角色与陶罐互动，背景可见窗棂',
      ),
      bottom: rich(
        '旧木窗边的小书桌，桌面上摆着陶罐与干叶',
        '左侧暖黄侧光为主光，道具投下朝右长影',
        '前景桌沿虚化遮挡，中景角色与陶罐互动，背景可见窗棂',
      ),
    },
  ]
  const repeatedIssues = validatePanelBriefs(repeated, { enforceRichness: true })
  assert.equal(repeatedIssues.repeatedScenes.length > 0, true)
  assert.equal(repeatedIssues.repeatedLighting.length > 0, true)
  assert.equal(repeatedIssues.repeatedLayers.length > 0, true)
})

test('分镜提示词与修复提示词注入系列视觉规划与新字段要求', () => {
  const plan = fallbackSeriesPlan(panels)
  const prompt = buildBriefPrompt({ panels, character: '豚啵啵', style: '复古博物图鉴', seriesPlan: plan })
  assert.ok(prompt.includes(plan.visualConcept))
  assert.ok(prompt.includes(`#1 上格节拍：${plan.cards[0].beatTop}`))
  assert.ok(prompt.includes('scene：'))
  assert.ok(prompt.includes('composition：'))
  assert.ok(prompt.includes('backgroundDetails'))
  assert.ok(prompt.includes('同一个道具全篇最多出现在 3 张图内'))
  assert.ok(prompt.includes('同一张卡的上下格是一组小叙事'))

  const briefs = fallbackBriefs(panels)
  const issues = validatePanelBriefs(briefs, { enforceRichness: true })
  const repair = buildRepairPrompt(briefs, panels, issues, plan)
  assert.ok(repair.includes(plan.visualConcept))
  assert.ok(repair.includes('其它图片当前场景'))
  assert.ok(
    repair.includes(
      'shot、composition、scene、landmark、foreground、backgroundDetails、lighting、palette、emotionBeat、storyAction、props、characterChange、companion 和 staging',
    ),
  )
})

test('分镜提示词：targets/enrich 模式带当前分镜与手改字段说明', () => {
  const existing = fallbackBriefs(panels)
  existing[0].top.editedFields = ['description', 'scene']
  const prompt = buildBriefPrompt({
    panels,
    character: '豚啵啵',
    style: '复古博物图鉴',
    targets: [{ index: 0, panel: 'top' }],
    mode: 'enrich',
    existingBriefs: existing,
  })
  assert.ok(prompt.includes('只补丰富度'))
  assert.ok(prompt.includes('用户手改字段：description、scene，不要覆盖'))
  assert.ok(prompt.includes('当前分镜'))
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
  assert.deepEqual(clean.messages, [])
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

test('新导演字段归一化：props 支持字符串/对象数组、去重限 3 个并保留结构化字段', () => {
  const fromString = normalizePanelBrief({
    description:
      '角色在面包店展示柜前踮脚指向芋泥奶贝，托盘和夹子摆在手边，暖色灯光照亮货架与玻璃反光，画面有前后层次。',
    props: '奶贝、托盘、夹子、奶贝、多余道具',
  })
  assert.deepEqual(fromString.props, [
    { name: '奶贝', position: '', interaction: '', occlusion: '' },
    { name: '托盘', position: '', interaction: '', occlusion: '' },
    { name: '夹子', position: '', interaction: '', occlusion: '' },
  ])
  assert.equal(fromString.legacy, true)

  const fromArray = normalizePanelBrief({ props: [' 面包 ', ' 面包 ', '', '盘子'] })
  assert.deepEqual(
    fromArray.props.map((prop) => prop.name),
    ['面包', '盘子'],
  )

  const fromObjects = normalizePanelBrief({
    props: [
      { name: ' 芋泥奶贝 ', position: ' 左侧展示柜 ', interaction: ' 指向 ', occlusion: ' 无遮挡 ' },
      { name: '', position: '无效项' },
      { name: '木托盘', position: ' 角色左手边 ', interaction: ' 扶住 ', occlusion: ' 被前景遮挡 ' },
    ],
  })
  assert.deepEqual(fromObjects.props, [
    { name: '芋泥奶贝', position: '左侧展示柜', interaction: '指向', occlusion: '无遮挡' },
    { name: '木托盘', position: '角色左手边', interaction: '扶住', occlusion: '被前景遮挡' },
  ])
  assert.equal(fromObjects.legacy, undefined)

  const withExtra = normalizePanelBrief({
    description: '角色站在窗边',
    backgroundDetails: [' 墙面旧地图 ', '', '窗台薄荷', '多余项'],
    editedFields: ['description', 'description', 'scene'],
  })
  assert.deepEqual(withExtra.backgroundDetails, ['墙面旧地图', '窗台薄荷'])
  assert.deepEqual(withExtra.editedFields, ['description', 'scene'])
})

function richBrief(variant) {
  const data = [
    {
      shot: '七分身侧面，微俯视，面向左侧',
      composition: '主体位于画面左 1/3，占插画区高度约 60%，焦点在左侧展示柜，桌面线位于插画区 55% 高度',
      scene: '面包店透明展示柜前，左侧玻璃柜摆满芋泥奶贝，右侧木架通向操作台',
      landmark: '左侧芋泥奶贝托盘',
      foreground: '左下角玻璃反光与托盘边缘虚化遮挡',
      backgroundDetails: ['背景木架上的成排陶罐', '玻璃窗上的暖黄反光'],
      lighting: '左侧暖黄灯光照在玻璃柜上，影子落在右侧地面',
      palette: '主色暖赭与米黄，点缀砖红',
      layers: '前景托盘虚化，中景角色与展示柜，背景操作台纵深',
      emotionBeat: '挑花眼的期待，视线在展示柜左右移动',
      storyAction: '踮脚伸鳍指向展示柜里的奶贝',
      props: [
        {
          name: '芋泥奶贝',
          position: '左侧展示柜下层托盘里',
          interaction: '角色右前肢指向并触碰',
          occlusion: '无遮挡',
        },
        {
          name: '木托盘',
          position: '角色左手边柜台台面',
          interaction: '角色左前肢扶住托盘边缘',
          occlusion: '被前景桌沿轻微遮挡',
        },
      ],
      characterChange: '戴厨师帽、系围裙、脸颊沾面粉',
      companion: '小水滴精灵（帮手）：托着奶贝从柜边探身',
      staging: '戴厨师帽和围裙',
      description:
        '角色在透明展示柜前踮脚伸鳍指向芋泥奶贝，木托盘与夹子摆在手边，暖黄灯光照亮玻璃反光和木架，背景操作台形成纵深，画面里不要出现文字。',
      expression: '眉头轻挑，眼睛睁大看向左侧展示柜，嘴角微张',
      action: '身体侧向左侧展示柜并前倾，脚掌踮起，前肢伸向托盘',
      gesture: '靠近柜门一侧的前鳍抬起指向奶贝',
    },
    {
      shot: '半身近景，平视，侧后方回望',
      composition: '主体位于画面右 1/3，占插画区高度约 55%，焦点在左侧蒸笼，桌面线位于插画区 50% 高度',
      scene: '门口木桌与竹蒸笼旁，午后阳光从门外斜照到桌面',
      landmark: '门边竹蒸笼与木桌',
      foreground: '右侧竹蒸笼边缘和纸袋一角遮挡',
      backgroundDetails: ['门外石板路与远处屋顶', '门框边挂着的草帽'],
      lighting: '右前方午后暖光照亮桌面，门框投下斜长阴影',
      palette: '主色暖棕与奶油白，点缀砖红',
      layers: '前景蒸笼边缘，中景角色与木桌，背景门外石板路',
      emotionBeat: '闻到香味的满足，视线落在手中的年糕上',
      storyAction: '双前肢捧起黄油年糕凑近闻',
      props: [
        { name: '黄油年糕', position: '角色双前肢之间', interaction: '双前肢捧起凑近闻', occlusion: '无遮挡' },
        {
          name: '竹蒸笼',
          position: '角色右侧木桌边缘',
          interaction: '角色左前肢扶住蒸笼盖',
          occlusion: '被前景纸袋一角遮挡',
        },
      ],
      characterChange: '围蓝围巾、背小布包、嘴角沾奶渍',
      companion: '无额外配角',
      staging: '围蓝围巾并背小布包',
      description:
        '角色在门口木桌边捧起黄油年糕凑近闻，竹蒸笼和纸袋压住前景角落，午后暖光照亮桌面与门框，门外石板路延伸出远景，画面里不要出现文字。',
      expression: '眼睛弯起看向手中年糕，嘴角上扬，头部微侧',
      action: '身体侧向右侧木桌并微微后仰，双前肢托起年糕',
      gesture: '双前肢托住年糕凑近鼻尖',
    },
  ]
  return { index: variant < 2 ? 0 : 1, ...data[variant % 2] }
}

const richOptions = { enforceRichness: true, enforceDirectorFields: true, companionAllowed: true }

test('导演字段丰富度校验：完整分镜通过，禁止配角会报错', () => {
  const single = validatePanelBriefs([{ index: 0, top: richBrief(0), bottom: richBrief(1) }], richOptions)
  assert.equal(single.ok, true, single.messages.join('；'))
  assert.ok(single.panelScores['0:top'].score >= 80)

  const forbidden = validatePanelBriefs([{ index: 0, top: richBrief(0), bottom: richBrief(1) }], {
    ...richOptions,
    companionAllowed: false,
  })
  assert.equal(forbidden.ok, false)
  assert.ok(forbidden.messages.some((message) => message.includes('当前角色不允许配角')))

  const briefs = [
    { index: 0, top: richBrief(0), bottom: richBrief(1) },
    { index: 1, top: richBrief(2), bottom: richBrief(3) },
  ]
  const repeated = validatePanelBriefs(briefs, richOptions)
  assert.equal(repeated.ok, false)
  assert.ok(repeated.messages.length > 0)
})

test('结构化道具校验：缺位置/互动/遮挡与填料道具会被识别', () => {
  const top = {
    ...richBrief(0),
    props: [
      { name: '芋泥奶贝', position: '', interaction: '指向', occlusion: '无遮挡' },
      { name: '沙漏', position: '桌面中央', interaction: '扶住', occlusion: '' },
    ],
  }
  const issues = validatePanelBriefs([{ index: 0, top, bottom: richBrief(1) }], richOptions)
  assert.equal(issues.ok, false)
  const codes = issues.fieldIssues.map((issue) => issue.code)
  assert.ok(codes.includes('propPosition'))
  assert.ok(codes.includes('propOcclusion'))
  assert.ok(codes.includes('propFiller'))
  assert.ok(issues.fieldIssues.some((issue) => issue.message.includes('缺少位置')))
  assert.ok(issues.messages.some((message) => message.includes('道具「芋泥奶贝」缺少位置')))
})

test('空洞词校验：无具体方位/动作的柔和描述会被识别', () => {
  const top = { ...richBrief(0), scene: '柔和的光线里很丰富', composition: '构图丰富有细节' }
  const issues = validatePanelBriefs([{ index: 0, top, bottom: richBrief(1) }], richOptions)
  assert.equal(issues.ok, false)
  assert.ok(issues.genericIssues.some((issue) => issue.field === 'scene'))
  assert.ok(issues.genericIssues.some((issue) => issue.field === 'composition'))
  assert.ok(issues.messages.some((message) => message.includes('空洞词')))
})

test('同卡上下格差异：景别、光影、情绪雷同会被识别', () => {
  const top = {
    ...richBrief(0),
    shot: '全身正面',
    lighting: '左侧暖黄侧光',
    emotionBeat: '认真比较，视线在道具之间移动',
  }
  const bottom = {
    ...richBrief(1),
    shot: '全身正面，微俯视',
    lighting: '左侧暖黄侧光为主光',
    emotionBeat: '认真比较，视线在道具之间移动',
  }
  const issues = validatePanelBriefs([{ index: 0, top, bottom }], richOptions)
  assert.equal(issues.ok, false)
  const conflict = issues.sameCardConflicts.find((item) => item.index === 0)
  assert.ok(conflict)
  assert.ok(conflict.fields.includes('shot'))
  assert.ok(conflict.fields.includes('lighting'))
  assert.ok(conflict.fields.includes('emotionBeat'))
  assert.ok(issues.messages.some((message) => message.includes('上下格需要拉开差异')))
})

test('palette 继承系列色调：未继承只做警告不阻塞', () => {
  const top = { ...richBrief(0), palette: '主色灰蓝与薰衣草紫，点缀旧金' }
  const bottom = { ...richBrief(1), palette: '主色灰蓝与薰衣草紫，点缀旧金' }
  const issues = validatePanelBriefs([{ index: 0, top, bottom }], {
    ...richOptions,
    seriesPalette: '暖赭与米白，点缀砖红',
  })
  assert.equal(issues.ok, true, issues.messages.join('；'))
  assert.ok(issues.paletteIssues.length >= 2)
  assert.ok(issues.messages.some((message) => message.includes('palette 未继承系列色调')))
})

test('丰富度评分：完整分镜高分，缺项分镜低分并给出扣分原因', () => {
  const good = scorePanelBrief(richBrief(0), { seriesPalette: '暖赭与米白，点缀砖红' })
  assert.ok(good.score >= 80, good.deductions.join('；'))
  const sparse = scorePanelBrief(
    normalizePanelBrief({ description: '角色站在窗边', expression: '平静', action: '站着', gesture: '抬手' }),
  )
  assert.ok(sparse.score < 65)
  assert.ok(sparse.deductions.length > 0)
  const legacy = scorePanelBrief(
    normalizePanelBrief({
      description: '角色站在窗边',
      scene: '旧木窗边的小书桌',
      lighting: '柔和的光',
      foreground: '前景遮挡',
      props: ['茶杯'],
    }),
  )
  assert.ok(legacy.deductions.some((item) => item.includes('道具')))
})

test('mergeBrief：onlyFields 与 preserveFields 保护用户手改字段', () => {
  const base = {
    ...richBrief(0),
    description: '用户手改的画面描述',
    editedFields: ['description'],
  }
  const patch = { ...richBrief(1), description: '模型新描述', composition: '模型新构图' }
  const merged = mergeBrief(base, patch, {
    onlyFields: new Set(['description', 'composition']),
    preserveFields: new Set(['description']),
  })
  assert.equal(merged.description, '用户手改的画面描述')
  assert.equal(merged.composition, '模型新构图')
  assert.equal(merged.scene, base.scene)
  assert.deepEqual(merged.editedFields, ['description'])

  const full = mergeBrief(base, patch)
  assert.equal(full.description, '模型新描述')
  assert.equal(full.scene, patch.scene)
})

test('兜底分镜尊重角色配角权限，且 props 都是结构化真实道具', () => {
  const forbidden = fallbackBriefs(panels, false)
  for (const item of forbidden) {
    assert.equal(item.top.companion, '无额外配角')
    assert.equal(item.bottom.companion, '无额外配角')
  }
  const allowed = fallbackBriefs(panels, true)
  assert.ok(allowed.some((item) => item.top.companion !== '无额外配角' || item.bottom.companion !== '无额外配角'))
  for (const item of allowed) {
    for (const brief of [item.top, item.bottom]) {
      assert.ok((brief.props ?? []).length >= 2)
      for (const prop of brief.props ?? []) {
        assert.ok(prop.name.length <= 6)
        assert.equal(prop.name.includes('角色'), false)
        assert.ok(prop.position && prop.interaction && prop.occlusion)
      }
    }
  }
})
