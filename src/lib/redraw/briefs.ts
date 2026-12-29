/** 把两格文案转成插画分镜：每格拆成「画面简述 + 表情 + 动作 + 手势」，并校验重复与道具过载。 */

import { resolveCompanionPermission } from '../characters/prompt.ts'
import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { formatSeriesPlanForPrompt, isNoCompanionText, type RedrawSeriesPlan } from './series-plan.ts'

export interface PanelCopyInput {
  index: number
  top: string
  bottom: string
}

/** 结构化道具：名称、方位、与角色的互动、遮挡关系。 */
export interface PanelProp {
  name: string
  position: string
  interaction: string
  occlusion: string
}

export interface PanelBrief {
  description: string
  expression: string
  action: string
  gesture: string
  /** 景别与视角，例如全身侧身、半身特写 */
  shot?: string
  /** 角色造型、临时配饰、配角或状态 */
  staging?: string
  /** 场景与环境空间关系 */
  scene?: string
  /** 场景地标与空间位置 */
  landmark?: string
  /** 具体前景遮挡元素与位置 */
  foreground?: string
  /** 光源方向、冷暖、投影与氛围 */
  lighting?: string
  /** 旧版兼容字段：画面层次，新流程由 foreground + scene + backgroundDetails 派生 */
  layers?: string
  /** 本卡情绪节拍与视线目标 */
  emotionBeat?: string
  /** 可见叙事动作目标 */
  storyAction?: string
  /** 2–3 个结构化道具 */
  props?: PanelProp[]
  /** 至少 2 处可见人物变化 */
  characterChange?: string
  /** 配角安排；无配角写“无额外配角” */
  companion?: string
  /** 构图骨架：主体位置/占插画区高度比例/焦点方位/桌面线或地平线位置 */
  composition?: string
  /** 恰好 2 个背景陈设或远景暗示 */
  backgroundDetails?: string[]
  /** 本格主色 + 点缀色，继承系列 palette */
  palette?: string
  /** 用户手改过的字段，供“只补丰富度”保留 */
  editedFields?: string[]
  /** 旧版分镜标记：旧字符串 props 或纯字符串分镜迁移而来 */
  legacy?: boolean
}

export interface PanelBriefItem {
  index: number
  top: PanelBrief
  bottom: PanelBrief
}

export interface BuildPanelBriefsInput {
  panels: PanelCopyInput[]
  /** 分批生成时提供整组文案作为上下文；缺省使用 panels */
  contextPanels?: PanelCopyInput[]
  character: string
  style: string
  /** 整组系列视觉规划；提供后分镜和修复都要遵循色调/母题与每卡上下格节拍 */
  seriesPlan?: RedrawSeriesPlan | null
  /** 角色卡是否允许配角；缺省时从 character 文本推断 */
  companionAllowed?: boolean
  /** 只生成/重写指定格；缺省生成全部 */
  targets?: Array<{ index: number; panel: 'top' | 'bottom' }>
  /** enrich 只补缺失/不合格字段并保留用户手改字段 */
  mode?: 'full' | 'enrich'
  /** 现有分镜；targets/enrich 时作为基础与保留来源 */
  existingBriefs?: PanelBriefItem[]
  signal?: AbortSignal
}

export interface BuildPanelBriefsResult {
  briefs: PanelBriefItem[]
  warnings: string[]
}

function emptyBrief(): PanelBrief {
  return {
    shot: '全身正面，微俯视，身体朝向与相邻画面有变化',
    staging: '按角色可变项加入临时配饰或状态，保留固定服装与标志物',
    scene: '旧木窗边的小书桌旁，桌面上有与文案相关的器物，背景可见窗棂与墙面',
    landmark: '桌面右侧的旧台灯',
    foreground: '前景左下角桌沿与纸张边缘轻微虚化遮挡',
    lighting: '左侧暖色侧光为主光，道具投下朝右的柔和长影，环境暗部衬托主体',
    layers: '',
    emotionBeat: '专注中带着一点好奇，视线落在桌面核心物件上',
    storyAction: '角色侧身靠近桌面，伸前肢指向并触碰核心物件',
    props: [
      { name: '核心道具', position: '角色右手边桌面', interaction: '角色右前肢扶住并触碰', occlusion: '无遮挡' },
      { name: '辅助道具', position: '角色左手边桌面', interaction: '角色左前肢指向', occlusion: '无遮挡' },
    ],
    characterChange: '临时配饰一件，服装或材质状态一处，身体前倾',
    companion: '无额外配角',
    description:
      '角色围绕 2–3 个与文案意象直接相关的象征物做出与文案情绪呼应的动作，物件错落摆放并形成前中后景层次，画面里不要出现文字。',
    expression: '眉头微皱、眼睛看向文案情绪对应的方向、嘴角平直、头部微低，表情清晰可辨',
    action: '身体侧向一侧并前倾，靠近道具的一侧前肢抬起，与中心物件形成明确互动',
    gesture: '靠近道具一侧的前肢抬起并指向物件，动作清晰直接',
    composition: '主体位于画面左 1/3，占插画区高度约 60%，焦点在画面右下桌面，桌面线位于插画区 55% 高度',
    backgroundDetails: ['墙面挂着的旧地图', '窗台一盆薄荷'],
    palette: '主色赭石与米黄，点缀鼠尾草绿',
  }
}

const FALLBACK_BRIEF_SCENES = [
  '旧木窗边的小书桌旁，桌面摆着文案核心器物，窗棂与墙面形成背景纵深',
  '暖灯下的书架一角，柜顶与墙面器物错落，背景有柔和阴影',
  '靠墙的藤椅与矮几之间，地面铺着旧布，背景可见挂画与植物',
  '半开的木门与门厅相接，门外透进天光，门框形成天然框景',
  '铺着亚麻布的圆桌旁，桌上器皿成组，背景是带格子的窗',
  '木质工作台前，工具与纸张散落，背景木架与墙面构成纵深',
]
const FALLBACK_BRIEF_LANDMARKS = [
  '桌面核心器物',
  '柜顶摆件',
  '矮几上的茶杯',
  '门框边的挂钟',
  '窗台盆栽',
  '工作台工具架',
]
const FALLBACK_BRIEF_FOREGROUNDS = [
  '前景左下角桌沿与纸张边缘虚化遮挡',
  '前景右侧书脊与植物叶片形成框景',
  '前景下方柜角与散落道具虚化遮挡',
  '前景左上垂下的窗帘边缘形成框景',
  '前景右侧椅背形成虚化遮挡',
  '前景底部桌面与纸张一角虚化遮挡',
]
const FALLBACK_BRIEF_EMOTIONS = [
  '略带犹豫的好奇，视线落在桌面物件上',
  '发现答案的惊喜，视线沿着道具移动',
  '认真比较的专注，视线在道具之间来回',
  '松一口气的释然，抬头看向窗外',
  '轻松愉快的兴趣，视线看向手中的物件',
  '若有所思的沉静，视线落在远处',
]
const FALLBACK_BRIEF_ACTIONS = [
  '角色侧身靠近桌面，伸前肢指向核心物件',
  '角色踮脚向展示柜探身，前肢抬起触碰目标物件',
  '角色双前肢捧起物件凑近细看，身体微微前倾',
  '角色把选好的物件放进托盘，转身展示给旁边',
  '角色蹲下从矮柜取物，前臂扶住柜沿',
  '角色站在窗边举起物件借着光端详',
]
const FALLBACK_BRIEF_CHANGES = [
  '斜挎小布包，脸颊沾着一点纸屑，身体前倾',
  '头上系着小方巾，前肢沾着墨迹，改为蹲姿',
  '围上短围裙，衣角有褶皱，侧身回望',
  '背着小水壶，尾巴指向一侧，身体前倾',
  '戴着小草帽，肩头落着纸屑，重心前移',
  '抱着小布卷，胸前多一枚贴纸，半蹲看向桌面',
]
const FALLBACK_BRIEF_PROPS = ['茶杯', '书页', '小盆栽', '木托盘', '布巾', '纸卷']
const FALLBACK_BRIEF_DESCRIPTIONS = [
  '角色在窗边小书桌旁侧身前倾，伸前肢指向桌面核心器物，另外两件道具错落摆在手边，窗棂和墙面形成背景纵深，画面里不要出现文字。',
  '角色在暖灯书架前踮脚探身，抱起一件核心物件仔细查看，脚边散落辅助道具，柜顶摆件与墙面构成前后层次，画面里不要出现文字。',
  '角色坐在藤椅与矮几之间，把道具在桌面上排成一排逐个比较，肩膀微耸，背景挂画和植物形成空间纵深，画面里不要出现文字。',
  '角色站在半开的木门边回头，前肢扶住门框并指向门外，地面上有辅助道具的影子，门框形成框景与远景，画面里不要出现文字。',
  '角色俯身在圆形亚麻桌旁，前肢整理桌面器皿与核心道具，身体重心前移，背景格子窗透进柔和日光，画面里不要出现文字。',
  '角色在木质工作台前蹲下，从矮柜取出物件并转身展示，台面工具与背景木架形成层次，画面里不要出现文字。',
]
const FALLBACK_BRIEF_EXPRESSIONS = [
  '眉头轻挑、眼睛睁大看向桌面物件、嘴角微张、头部微微前倾',
  '眉眼舒展、眼睛弯起看向手中物件、嘴角上扬、头部侧倾',
  '眉头微收、眼睛在物件之间移动、嘴角抿紧、额头略低',
  '眼睛弯起、视线看向门外、嘴角带笑、头部轻侧',
  '眼神专注、视线落在桌面、嘴角平直、头部微低',
  '眉头放松、眼睛看向前方、嘴唇微张、头部转向一侧',
]
const FALLBACK_BRIEF_GESTURES = [
  '靠近桌面一侧的前肢抬起指向核心物件',
  '双前肢环抱手中物件，身体微微后仰',
  '一侧前肢在前方扶持器皿，另一侧前肢轻触物件边缘',
  '靠近门框一侧的前肢扶住门框，身体侧转',
  '前肢伸向桌面整理道具，另一侧前肢贴住桌沿',
  '前肢从矮柜取出物件并向上托起',
]
const FALLBACK_BRIEF_COMPANIONS = [
  '小水滴精灵（帮手）：从托盘旁探身，用小手扶住主角手里的道具，看向道具',
  '小星星跟班（观察）：趴在桌角抬头看主角，跟着主角的视线移动',
  '小纸团精灵（试吃）：坐在纸页旁捧着食物小口品尝，抬头对主角眨眼',
  '小面团精灵（捣蛋）：从道具后面探出头，伸出小手想碰主角手里的东西',
  '小海星（帮手）：贴在主角脚边，举着一片纸页递向主角',
  '小水滴精灵（引导）：飘在前景上方，指向画面中的关键物件',
]
const FALLBACK_BRIEF_PROP_POSITIONS = [
  '角色右手边桌面',
  '角色左手边桌面',
  '桌面右后方靠近窗棂',
  '桌面中央焦点处',
  '角色脚边地面',
  '角色左手边矮几上',
]
const FALLBACK_BRIEF_PROP_INTERACTIONS = [
  '角色右前肢扶住并触碰',
  '角色左前肢按住并指向',
  '角色双前肢捧起凑近查看',
  '角色前肢整理并推向前方',
  '角色前肢从旁边拿起递出',
  '角色前肢抵住并转动',
]
const FALLBACK_BRIEF_PROP_OCCLUSIONS = ['无遮挡', '被前景桌沿轻微遮挡', '被角色手臂部分遮挡', '无遮挡']
const FALLBACK_BRIEF_COMPOSITIONS = [
  '主体位于画面左 1/3，占插画区高度约 60%，焦点在右下桌面，桌面线位于插画区 55% 高度',
  '主体位于画面右 1/3，占插画区高度约 55%，焦点在左侧道具，桌面线位于插画区 50% 高度',
  '主体居中偏下，占插画区高度约 50%，焦点在角色手中的物件，地平线位于插画区 65% 高度',
  '主体位于画面左 2/3，占插画区高度约 65%，焦点在右上方门框，桌面线位于插画区 60% 高度',
  '主体位于画面右侧，占插画区高度约 55%，焦点在左侧桌面器皿，桌面线位于插画区 52% 高度',
  '主体居中偏左，占插画区高度约 60%，焦点在右下方工具，桌面线位于插画区 58% 高度',
]
const FALLBACK_BRIEF_BACKGROUNDS: string[][] = [
  ['墙面挂着的旧地图', '窗台一盆薄荷'],
  ['柜顶一排陶罐', '墙上木格窗'],
  ['门边挂着的草帽', '墙角藤编篮'],
  ['窗外远处的屋顶', '门框边的挂钟'],
  ['背景带格子的窗', '墙上晾着的布巾'],
  ['木架上的成排工具', '墙面斑驳的旧海报'],
]
const FALLBACK_BRIEF_PALETTES = [
  '主色暖赭与米黄，点缀鼠尾草绿',
  '主色暖棕与奶油白，点缀砖红',
  '主色米白与灰蓝，点缀芥末黄',
  '主色暖赭与旧金，点缀鼠尾草绿',
  '主色薰衣草紫与米白，点缀砖红',
  '主色砖红与暖棕，点缀灰蓝',
]
const FALLBACK_BRIEF_LIGHTINGS = [
  '左侧窗暖黄侧光为主光，道具投影朝右下，背景偏冷灰蓝',
  '右侧低角度夕照暖光，角色左侧有轮廓光，投影朝左下，暗部偏冷',
  '顶部暖黄吊灯为主光，桌面亮部与背景冷暗拉开对比，投影朝下',
  '窗外冷色天光为主光，室内暖灯补亮角色右侧，投影朝左，冷暖对比明显',
  '左上方暖色侧光，角色右侧形成轮廓光，道具投影朝右下',
  '右上方冷色天光，桌面暖灯从左侧补光，投影朝左下',
]
const FALLBACK_BRIEF_STAGINGS = [
  '戴厨师帽与围裙，保留固定服装和标志物',
  '系小方巾与短围裙，衣角有褶皱',
  '背小布包并围着蓝围巾',
  '戴小草帽，前肢沾着墨迹',
  '抱小布卷，胸前贴着一枚贴纸',
  '围裙口袋露出纸条，肩头落着纸屑',
]

function variantBrief(position: number, companionAllowed = true, totalSlots = 0): PanelBrief {
  const base = emptyBrief()
  const pick = <T>(list: T[], offset = 0): T => list[(position + offset) % list.length] as T
  const withCompanion =
    companionAllowed && (totalSlots <= 1 ? true : totalSlots === 2 ? position === 0 : position % 3 !== 2)
  const prop = (offset: number): PanelProp => ({
    name: pick(FALLBACK_BRIEF_PROPS, offset),
    position: pick(FALLBACK_BRIEF_PROP_POSITIONS, offset + 1),
    interaction: pick(FALLBACK_BRIEF_PROP_INTERACTIONS, offset + 2),
    occlusion: pick(FALLBACK_BRIEF_PROP_OCCLUSIONS, offset),
  })
  return {
    ...base,
    shot: position % 2 === 0 ? '七分身侧身，微俯视，角色朝向画面一侧' : '半身近景，平视，侧后方接近回头',
    staging: pick(FALLBACK_BRIEF_STAGINGS, 1),
    scene: pick(FALLBACK_BRIEF_SCENES, 1),
    landmark: pick(FALLBACK_BRIEF_LANDMARKS, 2),
    foreground: pick(FALLBACK_BRIEF_FOREGROUNDS, 3),
    lighting: pick(FALLBACK_BRIEF_LIGHTINGS, 1),
    emotionBeat: pick(FALLBACK_BRIEF_EMOTIONS, 4),
    storyAction: pick(FALLBACK_BRIEF_ACTIONS, 2),
    props: [prop(1), prop(3)],
    characterChange: pick(FALLBACK_BRIEF_CHANGES, 2),
    companion: withCompanion ? pick(FALLBACK_BRIEF_COMPANIONS, 2) : '无额外配角',
    description: pick(FALLBACK_BRIEF_DESCRIPTIONS, 1),
    expression: pick(FALLBACK_BRIEF_EXPRESSIONS, 1),
    action: pick(FALLBACK_BRIEF_ACTIONS, 1),
    gesture: pick(FALLBACK_BRIEF_GESTURES, 1),
    composition: pick(FALLBACK_BRIEF_COMPOSITIONS, 2),
    backgroundDetails: [...(pick(FALLBACK_BRIEF_BACKGROUNDS, 1) as string[])],
    palette: pick(FALLBACK_BRIEF_PALETTES, 3),
  }
}

export function fallbackPanelBrief(): PanelBrief {
  return emptyBrief()
}

export function fallbackBriefs(panels: PanelCopyInput[], companionAllowed = true): PanelBriefItem[] {
  const totalSlots = panels.length * 2
  return panels.map((panel, position) => ({
    index: panel.index,
    top: variantBrief(position * 2, companionAllowed, totalSlots),
    bottom: variantBrief(position * 2 + 1, companionAllowed, totalSlots),
  }))
}

const PROP_NAME_MAX = 24
const PROP_TEXT_MAX = 40

function normalizeStringList(value: unknown, maxItems: number, maxChars: number): string[] {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[、,，;；\n]/) : []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const text = item.replace(/\s+/g, ' ').trim().slice(0, maxChars)
    if (!text || out.includes(text)) continue
    out.push(text)
    if (out.length >= maxItems) break
  }
  return out
}

/** 兼容旧草稿里的字符串道具数组与新的结构化道具对象数组。 */
function normalizeProps(value: unknown): PanelProp[] {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[、,，;；\n]/) : []
  const seen = new Set<string>()
  const out: PanelProp[] = []
  for (const item of raw) {
    if (typeof item === 'string') {
      const name = item.replace(/\s+/g, ' ').trim().slice(0, PROP_NAME_MAX)
      if (!name) continue
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ name, position: '', interaction: '', occlusion: '' })
      if (out.length >= 3) break
      continue
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const readProp = (key: string, max: number) =>
      typeof record[key] === 'string' ? (record[key] as string).replace(/\s+/g, ' ').trim().slice(0, max) : ''
    const name = readProp('name', PROP_NAME_MAX)
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      name,
      position: readProp('position', PROP_TEXT_MAX),
      interaction: readProp('interaction', PROP_TEXT_MAX),
      occlusion: readProp('occlusion', PROP_TEXT_MAX),
    })
    if (out.length >= 3) break
  }
  return out
}

function rawPropsHaveLegacyShape(value: unknown): boolean {
  if (typeof value === 'string') return true
  if (!Array.isArray(value)) return false
  return value.some((item) => typeof item === 'string')
}

export function isLegacyPanelBrief(brief: PanelBrief | undefined): boolean {
  if (!brief) return false
  return brief.legacy === true
}

export function hasStructuredProps(brief: PanelBrief | undefined): boolean {
  return Boolean(brief?.props?.some((prop) => prop.position || prop.interaction || prop.occlusion))
}

export function normalizePanelBrief(value: unknown): PanelBrief {
  if (typeof value === 'string') {
    return {
      description: value.trim(),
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
      legacy: true,
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...emptyBrief() }
  const record = value as Record<string, unknown>
  const read = (key: string) => (typeof record[key] === 'string' ? (record[key] as string).trim() : '')
  const legacyProps = rawPropsHaveLegacyShape(record.props)
  const brief: PanelBrief = {
    description: read('description'),
    expression: read('expression'),
    action: read('action'),
    gesture: read('gesture'),
    shot: read('shot'),
    staging: read('staging'),
    scene: read('scene'),
    landmark: read('landmark'),
    foreground: read('foreground'),
    lighting: read('lighting'),
    layers: read('layers'),
    emotionBeat: read('emotionBeat'),
    storyAction: read('storyAction'),
    props: normalizeProps(record.props),
    characterChange: read('characterChange'),
    companion: read('companion'),
    composition: read('composition'),
    backgroundDetails: normalizeStringList(record.backgroundDetails, 2, 40),
    palette: read('palette'),
  }
  const editedFields = normalizeStringList(record.editedFields, 30, 24)
  if (editedFields.length > 0) brief.editedFields = editedFields
  if (legacyProps) brief.legacy = true
  if (
    !brief.description &&
    !brief.expression &&
    !brief.action &&
    !brief.gesture &&
    !brief.shot &&
    !brief.staging &&
    !brief.scene &&
    !brief.landmark &&
    !brief.foreground &&
    !brief.lighting &&
    !brief.layers &&
    !brief.emotionBeat &&
    !brief.storyAction &&
    (brief.props?.length ?? 0) === 0 &&
    !brief.characterChange &&
    !brief.companion &&
    !brief.composition &&
    (brief.backgroundDetails?.length ?? 0) === 0 &&
    !brief.palette
  ) {
    return { ...emptyBrief() }
  }
  return brief
}

function toBriefItem(item: unknown): PanelBriefItem | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const index = typeof record.index === 'number' ? record.index : Number(record.index)
  if (!Number.isInteger(index)) return null
  return {
    index,
    top: normalizePanelBrief(record.top),
    bottom: normalizePanelBrief(record.bottom),
  }
}

function parseBriefMap(raw: string): Map<number, PanelBriefItem> {
  const data = extractJson(raw, '分镜提示词')
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).items)
      ? ((data as Record<string, unknown>).items as unknown[])
      : []
  const byIndex = new Map<number, PanelBriefItem>()
  for (const item of list) {
    const brief = toBriefItem(item)
    if (brief) byIndex.set(brief.index, brief)
  }
  return byIndex
}

export function parsePanelBriefs(raw: string, panels: PanelCopyInput[]): PanelBriefItem[] {
  const byIndex = parseBriefMap(raw)
  return panels.map((panel) => {
    const found = byIndex.get(panel.index)
    return {
      index: panel.index,
      top: found?.top ?? emptyBrief(),
      bottom: found?.bottom ?? emptyBrief(),
    }
  })
}

/** 为每张图构造带前后文上下文的文案块，帮助模型理解跨图断句。 */
export function buildPanelBriefContexts(panels: PanelCopyInput[]): string {
  return panels
    .map((panel, position) => {
      const prevBottom = panels[position - 1]?.bottom
      const nextTop = panels[position + 1]?.top
      return [
        `#${panel.index + 1}`,
        `上一张下格（仅用于理解上下文）：${prevBottom || '（无）'}`,
        `当前上格：${panel.top || '（空）'}`,
        `当前下格：${panel.bottom || '（空）'}`,
        `下一张上格（仅用于理解上下文）：${nextTop || '（无）'}`,
      ].join('\n')
    })
    .join('\n\n')
}

const BRIEF_RULES = `要求：
- 分工边界：系列视觉规划只提供整组视觉概念、色调、主题元素和每张卡的上下格节拍/对比轴/道具母题；每格的 scene、landmark、foreground、lighting、shot、emotionBeat、storyAction、props、composition 必须独立设计，禁止照抄系列规划或相邻格。
- 文案可能跨图断句：先结合上一张下格、当前上下格、下一张上格理解当前图在整段里的完整意思，再设计当前图画面，不要按孤立半句字面配图。
- 上下格分别设计：同一张卡的上下格是一组小叙事（上格建立/铺垫/提问，下格转折/揭晓/收束），按对比轴让景别、光影方向/冷暖、情绪、场景至少 2 项明显不同；禁止上下格复用同一套场景、光影、景别和动作。
- 画面目标为中等偏高密度：一格必须是一个完整叙事画面，包含主体角色动作、构图骨架、场景地标、2 个背景陈设、前景遮挡、明确光影、2–3 个服务语义的互动道具、至少 2 处人物变化；禁止只剩角色加空白纸面的构图；插画铺满整格，顶部约 20% 保持简洁背景作为后期叠字区，角色脸部和关键道具不要进入顶部叠字区。
- 系列节奏：参考整组文案与系列视觉规划，让相邻卡片在场景、地标、前景、光影、景别、色调、情绪节拍、人物变化、道具和配角上形成变化与节奏，不要所有卡都套同一模板。
- 禁止默认堆砌沙漏、旧书、卷轴、天平、钟表、齿轮、羽毛笔、墨水瓶等通用古董填料；道具必须从文案意象里提炼；同一个道具全篇最多出现在 3 张图内，所有场景、地标、前景、光影、情绪节拍和 description 必须互不重复。
- shot：写清画面景别、机位视角和人物朝向，例如全身正面、七分身侧身、半身特写、微俯视、侧后方回头；相邻两格的景别和人物朝向必须有变化，同一张卡上下格景别必须不同。
- composition：写清主体在画面左/中/右哪一侧、占插画区高度约百分比、视觉焦点方位、桌面线或地平线位于插画区约百分之多少高度；必须包含方位词和数字。
- scene：写清具体环境与空间关系（例如面包店透明展示柜前、门口木桌旁），不能只写“室内”“背景”这种空泛词。
- landmark：写清一个可画出来的场景地标物、方位和相对大小（例如桌面右侧黄铜台灯、门边竹蒸笼），相邻卡不能相同。
- foreground：写清一个具体前景遮挡元素、方位和遮挡关系（例如左下角托盘边缘虚化、右侧玻璃柜反光、纸袋一角遮挡）；前景不得遮挡角色脸部、关键道具或顶部叠字区。
- backgroundDetails：恰好列出 2 个可画的环境陈设或远景暗示（例如墙面旧地图、窗台薄荷、远处屋顶），不得与 landmark 重复。
- lighting：写清主光源方向、冷暖、明暗变化、投影方向和氛围（例如左侧暖黄侧光、窗外冷色天光与室内暖灯对比），必须同时包含方向词和冷暖词，不要写“光线良好”等空话。
- palette：写本格主色 + 点缀色，必须继承系列视觉规划 palette 里的主色或点缀色（例如“主色赭石与米黄，点缀鼠尾草绿”）。
- emotionBeat：写本卡情绪节拍/转折和视线目标，必须从文案潜台词推导；禁止所有格都写“开心”；例如“挑花眼的期待，视线在展示柜左右移动”“发现宝藏的惊喜，视线锁定手中食物”“闻到香味的满足，眼睛弯起看向食物”。相邻两格情绪节拍不能相同。
- storyAction：写一个可见的叙事动作目标，必须包含互动动词，例如“踮脚伸鳍指向展示柜里的奶贝”“双前肢捧年糕凑近闻”“把选好的食物放进托盘并回头展示”，不要写抽象心理词。
- props：恰好列出 2–3 个对象，每项包含 name（道具名）、position（方位+相对位置，必须含左/右/上/下/旁/侧/前/后等方位词）、interaction（与角色的动作关系，必须含拿/捧/指/推/递/放/扶/抱/碰/触/闻/看/举/托/整理/打开/掀/拉/系/挂/贴/按/翻/摆/端/夹/舀/倒/撒等动词）、occlusion（遮挡关系，写“无遮挡”或具体遮挡）；道具从文案意象提炼，不要额外增加无关道具。
- characterChange：写清相对相邻卡至少 2 处可见变化（临时配饰、服装状态、材质细节、姿态或表情），例如“戴厨师帽、系围裙、脸颊沾面粉”“围蓝围巾、背小包、嘴角奶渍”；只能使用角色设定“可变/表演”许可内的变化，不得改变物种、固定服装、固定标志物和比例。
- staging：只写本卡的临时配饰、服装状态、材质细节或小道具，不要在这里重复配角安排；没有合适理由写“无额外配饰”。
- companion：__COMPANION_RULE__ 有配角时必须写清身份、职责（引导/帮手/试吃/捣蛋/观察等）、动作、与主角或道具的互动及位置；配角体型约主角 1/3，不抢主体、不遮挡固定标志物。无配角时必须写“无额外配角”。
- description：60–120 字，写清角色动作、2–3 个服务语义的道具（名称要与 props 对应）、环境位置关系、角色状态或材质细节，以及物件如何围绕或衬托角色；画面里不要出现文字。描述要完整，不要截断句子。
- expression：必须写可画的面部细节——眉毛、眼睛、嘴角、视线方向、头部角度，不能只写“专注”“沉思”一个情绪词；情绪必须匹配 emotionBeat，除非文案明确轻快搞笑，禁止所有格都写张嘴大笑、看镜头。
- action：写大幅、有方向的动作，包含身体朝向（面向 / 侧身 / 背对）、前倾或后仰、重心高低以及与道具的互动；避免“微微俯身、端详、专注地看”这类小动作。示例：侧身面向左侧木门、上身前倾约 30°、双脚一前一后站稳，前肢伸向门缝。
- gesture：写任何角色都能做的肢体动作（前肢 / 鳍手抬起、伸出、抵住、指向、环抱、贴靠、托起），禁止写托腮、托下巴、握笔、按住纸角、握拳、摊手、比数字、捂脸、双手合十、手指 / 掌心类依赖人类手指的手势。示例：靠近木门一侧的前肢抬起并抵住门板；双前肢环抱木匣。
- 禁止空洞词：柔和、丰富、细节、氛围感、背景虚化、围绕文案、与文案相关、合适、自然、精致、美观、画面感；每个字段都要写具体名词、方位、方向或动作，不能只写形容词。
- 主角统一用「角色」指代；角色设定里的固定物种、固定服装、固定标志物和禁改项不要改写，但「可变」「表演」明确允许的临时配饰、状态和配角可以写进 staging/companion，不得遮挡或替换固定服装和标志物。
- 如果角色设定写明没有手指、鳍状手、翅膀或蹄，只写该角色实际能做的肢体动作，不要求人类手指才能完成的手势。
- 保持风格设定（__STYLE__）要求的绘画质感；场景与道具从文案意象出发，不要现代场景、不要办公电脑等现代器物（除非风格和系列规划明确允许）。
- 不要出现任何文字、标题、字母、数字、logo、水印，也不要把文案原文写进画面描述。
- 角色设定：__CHARACTER__
- 风格：__STYLE__
- 系列视觉规划：__SERIES_PLAN__`

const JSON_SCHEMA_LINE =
  '[{"index":0,"top":{"shot":"景别/视角/朝向","composition":"主体位置/占插画区高度比例/焦点方位/桌面线或地平线位置","scene":"环境与空间关系","landmark":"场景地标物与位置","foreground":"前景遮挡元素与位置","backgroundDetails":["背景陈设1","背景陈设2"],"lighting":"光源/方向/冷暖/投影/氛围","palette":"主色+点缀色","emotionBeat":"情绪节拍与视线目标","storyAction":"可见叙事动作目标","props":[{"name":"道具名","position":"方位+相对位置","interaction":"与角色的动作关系","occlusion":"遮挡关系或无遮挡"}],"characterChange":"至少2处人物变化","companion":"配角身份/职责/动作/互动，或无额外配角","staging":"造型/配饰/状态","description":"上格画面简述（60–120字）","expression":"表情","action":"动作","gesture":"手势"},"bottom":{"shot":"景别/视角/朝向","composition":"主体位置/占插画区高度比例/焦点方位/桌面线或地平线位置","scene":"环境与空间关系","landmark":"场景地标物与位置","foreground":"前景遮挡元素与位置","backgroundDetails":["背景陈设1","背景陈设2"],"lighting":"光源/方向/冷暖/投影/氛围","palette":"主色+点缀色","emotionBeat":"情绪节拍与视线目标","storyAction":"可见叙事动作目标","props":[{"name":"道具名","position":"方位+相对位置","interaction":"与角色的动作关系","occlusion":"遮挡关系或无遮挡"}],"characterChange":"至少2处人物变化","companion":"配角身份/职责/动作/互动，或无额外配角","staging":"造型/配饰/状态","description":"下格画面简述（60–120字）","expression":"表情","action":"动作","gesture":"手势"}}]'

export function buildBriefPrompt(input: BuildPanelBriefsInput): string {
  const companionAllowed = input.companionAllowed ?? resolveCompanionPermission(input.character)
  const companionRule = companionAllowed
    ? '当前角色允许出现配角：按系列视觉规划的配角节奏填写；有配角的卡写完整身份/职责/动作/互动，无配角的卡必须写“无额外配角”。'
    : '当前角色不允许出现配角：每一格 companion 必须写“无额外配角”，不得安排任何第二角色、小动物或小精灵。'
  const seriesCardIndexes = input.panels.flatMap((panel) => [panel.index - 1, panel.index, panel.index + 1])
  const rules = BRIEF_RULES.replace('__COMPANION_RULE__', companionRule)
    .replace('__CHARACTER__', input.character.slice(0, 1600) || '参考角色参考图')
    .replace('__STYLE__', input.style.slice(0, 1200) || '复古博物图鉴')
    .replace('__SERIES_PLAN__', formatSeriesPlanForPrompt(input.seriesPlan, seriesCardIndexes))
  const targets = input.targets && input.targets.length > 0 ? input.targets : null
  const existingText =
    targets && input.existingBriefs
      ? targets
          .map(({ index, panel }) => {
            const item = input.existingBriefs?.find((entry) => entry.index === index)
            const brief = panel === 'top' ? item?.top : item?.bottom
            const edited = brief?.editedFields?.length
              ? `（用户手改字段：${brief.editedFields.join('、')}，不要覆盖）`
              : ''
            return `#${index + 1} ${panel === 'top' ? '上格' : '下格'} 当前分镜：${briefSummaryForRepair(brief)}${edited}`
          })
          .join('\n')
      : ''
  const modeNote =
    input.mode === 'enrich'
      ? '\n本次为“只补丰富度”：只重写缺失或不合格的字段，已有且合格的字段保持原值，用户手改字段不得覆盖。'
      : targets
        ? '\n本次只重写下面指定的格，其余格保持不动。'
        : ''
  return `你是插画分镜师。下面每一条是一张上下双格图的两格文案，以及相邻文案作为上下文。请为每一格写分镜字段，供图像模型生成单格插画使用。${modeNote}

${rules}

只输出 JSON 数组，不要 Markdown 代码块、不要解释：
${JSON_SCHEMA_LINE}

文案与上下文：
${buildPanelBriefContexts(input.contextPanels ?? input.panels)}${existingText ? `\n\n需要重写/补齐的当前分镜：\n${existingText}` : ''}`
}

function briefSummaryForRepair(brief: PanelBrief | undefined): string {
  if (!brief) return '（无）'
  const props = (brief.props ?? [])
    .map((prop) => [prop.name, prop.position, prop.interaction, prop.occlusion].filter(Boolean).join('/'))
    .join(' | ')
  return [
    `shot=${brief.shot || ''}`,
    `composition=${brief.composition || ''}`,
    `scene=${brief.scene || ''}`,
    `landmark=${brief.landmark || ''}`,
    `foreground=${brief.foreground || ''}`,
    `backgroundDetails=${(brief.backgroundDetails ?? []).join('/')}`,
    `lighting=${brief.lighting || ''}`,
    `palette=${brief.palette || ''}`,
    `emotionBeat=${brief.emotionBeat || ''}`,
    `storyAction=${brief.storyAction || ''}`,
    `props=${props}`,
    `characterChange=${brief.characterChange || ''}`,
    `companion=${brief.companion || ''}`,
    `staging=${brief.staging || ''}`,
  ].join('；')
}

function briefSceneSummaryForRepair(brief: PanelBrief | undefined): string {
  if (!brief) return '（无）'
  const props = (brief.props ?? [])
    .map((prop) => prop.name)
    .filter(Boolean)
    .join('、')
  return [
    `shot=${brief.shot || ''}`,
    `scene=${brief.scene || ''}`,
    `landmark=${brief.landmark || ''}`,
    `foreground=${brief.foreground || ''}`,
    `lighting=${brief.lighting || ''}`,
    `emotionBeat=${brief.emotionBeat || ''}`,
    `props=${props}`,
  ].join('；')
}

/** 只取当前批及前后各一张，避免每个批次重复携带全量文案。 */
export function briefContextWindow(panels: PanelCopyInput[], batch: PanelCopyInput[]): PanelCopyInput[] {
  const firstIndex = batch[0]?.index
  const lastIndex = batch[batch.length - 1]?.index
  if (firstIndex === undefined || lastIndex === undefined) return panels
  const first = panels.findIndex((panel) => panel.index === firstIndex)
  const last = panels.findIndex((panel) => panel.index === lastIndex)
  if (first < 0 || last < 0) return panels
  return panels.slice(Math.max(0, first - 1), Math.min(panels.length, last + 2))
}

export function buildRepairPrompt(
  briefs: PanelBriefItem[],
  problemPanels: PanelCopyInput[],
  issues: PanelBriefIssues,
  seriesPlan?: RedrawSeriesPlan | null,
  companionAllowed = true,
  options: { onlyFields?: string[]; preserveNote?: string } = {},
): string {
  const current = problemPanels
    .map((panel) => {
      const brief = briefs.find((item) => item.index === panel.index)
      return `#${panel.index + 1} 原分镜：上格 ${briefSummaryForRepair(brief?.top)}；下格 ${briefSummaryForRepair(brief?.bottom)}`
    })
    .join('\n')
  const usedScenes = briefs
    .filter((item) => !problemPanels.some((panel) => panel.index === item.index))
    .map(
      (item) =>
        `#${item.index + 1} 上格 ${briefSceneSummaryForRepair(item.top)}；下格 ${briefSceneSummaryForRepair(item.bottom)}`,
    )
    .join('\n')
  const seriesCardIndexes = problemPanels.flatMap((panel) => [panel.index - 1, panel.index, panel.index + 1])
  const companionRule = companionAllowed
    ? '配角按规划节奏安排，有配角必须写身份/职责/动作/互动，无配角写“无额外配角”。'
    : '当前角色不允许配角：所有 companion 必须写“无额外配角”，不得安排任何第二角色。'
  const onlyFields = options.onlyFields && options.onlyFields.length > 0 ? options.onlyFields : null
  const fieldRule = onlyFields
    ? `- 本次只重写这些字段：${onlyFields.join('、')}；其余字段保持原值，用户手改字段不要覆盖。`
    : '- 同时重写或补齐 shot、composition、scene、landmark、foreground、backgroundDetails、lighting、palette、emotionBeat、storyAction、props、characterChange、companion 和 staging，确保景别、构图、人物朝向、场景、光影、情绪节拍、叙事动作、前景、背景陈设、人物变化、2–3 个互动道具和配角与其它图片有变化；固定物种、固定服装和固定标志物不要改写。'
  const preserveNote = options.preserveNote ? `\n- ${options.preserveNote}` : ''
  return `你之前生成的分镜存在问题，请只重写下列图片的分镜，其余图片保持不动。

问题：
${issues.messages.map((message) => `- ${message}`).join('\n')}

系列视觉规划：
${formatSeriesPlanForPrompt(seriesPlan, seriesCardIndexes)}

其它图片当前场景与导演字段（不要撞车）：
${usedScenes || '（无）'}

修复要求：
- 被点名的图片必须换成与其它图片不同的专属场景、地标、前景、角色动作和视觉隐喻，不能复用原描述。
${fieldRule}${preserveNote}
- ${companionRule}
- 每张图围绕当前文案意思设计 2–3 个直接服务语义的道具（含 position/interaction/occlusion），禁止再用沙漏、旧书、卷轴、天平、钟表、齿轮、羽毛笔、墨水瓶等通用古董填料凑数（除非该道具确实是本张文案的核心意象）。
- 保留可画面部细节、身体朝向、肢体无关手势和无手指角色约束；禁止空洞词。
- 只输出 JSON 数组，包含被点名的图片编号：${JSON_SCHEMA_LINE}

问题图片的文案上下文：
${buildPanelBriefContexts(problemPanels)}

原分镜（需要重写）：
${current}`
}

const FILLER_PROPS = ['沙漏', '卷轴', '天平', '钟表', '怀表', '齿轮', '羽毛笔', '墨水瓶', '书']

const COMPARE_STRIP = /[\s，。、；：！？,.;:!?「」『』“”"'（）()【】[\]—\-…]/g

function normalizeForCompare(text: string): string {
  return text.replace(COMPARE_STRIP, '').trim()
}

function bigramDice(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return 0
  const grams = (text: string) => {
    const set = new Set<string>()
    const list = Array.from(text)
    for (let index = 0; index < list.length - 1; index += 1) set.add(`${list[index]}${list[index + 1]}`)
    return set
  }
  const ga = grams(a)
  const gb = grams(b)
  let overlap = 0
  for (const gram of ga) if (gb.has(gram)) overlap += 1
  return (2 * overlap) / (ga.size + gb.size)
}

export interface PanelFieldIssue {
  index: number
  panel: 'top' | 'bottom'
  field: string
  code: string
  message: string
}

export interface PanelScore {
  score: number
  deductions: string[]
}

export interface SameCardConflict {
  index: number
  fields: string[]
  message: string
}

export interface PanelBriefIssues {
  ok: boolean
  duplicateGroups: Array<{
    images: number[]
    panels: Array<{ index: number; panel: 'top' | 'bottom' }>
    reason: string
  }>
  overusedProps: Array<{ prop: string; images: number[]; count: number }>
  repeatedShots: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    shot: string
  }>
  repeatedStagings: Array<{
    panels: Array<{ index: number; panel: 'top' | 'bottom' }>
    staging: string
  }>
  sparsePanels: Array<{ index: number; panel: 'top' | 'bottom'; missing: string[] }>
  repeatedScenes: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    scene: string
  }>
  repeatedLighting: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    lighting: string
  }>
  repeatedLayers: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    layers: string
  }>
  repeatedEmotions: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    emotion: string
  }>
  repeatedStoryActions: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    action: string
  }>
  repeatedForegrounds: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    foreground: string
  }>
  repeatedCharacterChanges: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    change: string
  }>
  repeatedCompanions: Array<{
    panels: Array<{ index: number; panel: 'top' | 'bottom' }>
    companion: string
  }>
  fieldIssues: PanelFieldIssue[]
  genericIssues: PanelFieldIssue[]
  paletteIssues: PanelFieldIssue[]
  sameCardConflicts: SameCardConflict[]
  panelScores: Record<string, PanelScore>
  legacyPanels: Array<{ index: number; panel: 'top' | 'bottom' }>
  messages: string[]
}

export interface ValidatePanelBriefOptions {
  /** 强制检查 scene/lighting/layers/description 丰富度；旧草稿全为空时默认跳过 */
  enforceRichness?: boolean
  /** 强制检查新增导演字段；出现任一新增字段时默认开启 */
  enforceDirectorFields?: boolean
  /** 角色卡是否允许配角；false 时 companion 必须为无额外配角 */
  companionAllowed?: boolean
  /** 系列规划色调，用于校验本格 palette 继承 */
  seriesPalette?: string
  /** 系列主题元素，用于提示母题复现（非阻塞） */
  recurringMotifs?: string[]
}

const POSITION_PATTERN = /左|右|上|下|旁|侧|前|后|角|边|顶|底|里|外|之间|中/
const INTERACTION_PATTERN =
  /拿|捧|指|推|递|放|扶|抱|碰|触|闻|看|举|托|整理|打开|掀|拉|系|挂|贴|按|翻|摆|端|夹|舀|倒|撒|握|抓|压|收|取|触碰|抵/
const LIGHT_DIRECTION_PATTERN = /左|右|上|下|侧|顶|逆|顺|斜|窗|灯|阳光|月光|烛光|天光|夕照|光从|来自/
const LIGHT_TEMP_PATTERN = /暖|冷|暖黄|冷蓝|冷暖|偏暖|偏冷|烛黄|夕照/
const OCCLUSION_PATTERN = /遮挡|遮住|挡住|虚化|框景|前景|掩映|遮|挡/
const FACE_PATTERN = /眉|眼|嘴角|嘴|视线|头/
const ACTION_DIRECTION_PATTERN =
  /面向|侧身|侧向|转身|前倾|后仰|俯身|仰头|低头|蹲|踮|重心|背对|回头|抬|伸|拿|指|抱|推|递|放|捧/
const SHOT_TYPE_PATTERN = /全身|七分身|半身|特写/
const CHANGE_SPLIT_PATTERN = /[、,，;；\n]+/
const GENERIC_HARD_WORDS = ['围绕文案', '与文案相关', '氛围感', '画面感', '背景虚化']
const GENERIC_SOFT_WORDS = ['柔和', '丰富', '细节', '合适', '自然', '精致', '美观']

function isFillerPropName(name: string): boolean {
  const value = name.trim()
  if (!value) return false
  return FILLER_PROPS.some((filler) => value === filler || (filler !== '书' && value.includes(filler)))
}

const CONCRETE_POSITION_PATTERN =
  /左侧|右侧|左上|左下|右上|右下|上方|下方|前方|后方|旁边|之间|中央|角落|边缘|桌面|手边|脚边/

function genericWordsIn(text: string): string[] {
  const value = text.trim()
  if (!value) return []
  const hits = GENERIC_HARD_WORDS.filter((word) => value.includes(word))
  if (
    !CONCRETE_POSITION_PATTERN.test(value) &&
    !INTERACTION_PATTERN.test(value) &&
    !LIGHT_DIRECTION_PATTERN.test(value) &&
    !/\d/.test(value)
  ) {
    hits.push(...GENERIC_SOFT_WORDS.filter((word) => value.includes(word)))
  }
  return [...new Set(hits)]
}

function splitChangeItems(text: string): string[] {
  return text
    .split(CHANGE_SPLIT_PATTERN)
    .map((item) => item.trim())
    .filter(Boolean)
}

function paletteTokens(text: string): string[] {
  return text
    .split(/[、，,;；/\s]+|与|和|及|点缀|局部|辅以/)
    .map((token) => token.replace(/^(主色|辅色|点缀色?|背景|暗部)/, '').trim())
    .filter((token) => token.length >= 2)
}

function paletteInherits(panelPalette: string, seriesPalette: string): boolean {
  const series = paletteTokens(seriesPalette)
  if (series.length === 0) return true
  const panel = paletteTokens(panelPalette)
  if (panel.length === 0) return false
  return series.some(
    (token) => panelPalette.includes(token) || panel.some((item) => item.includes(token) || token.includes(item)),
  )
}

/** 按字段规则计算单格丰富度分（0–100）与扣分原因，供 UI 诊断与生成门禁使用。 */
export function scorePanelBrief(brief: PanelBrief, options: { seriesPalette?: string } = {}): PanelScore {
  const deductions: string[] = []
  const text = (value?: string) => (value ?? '').trim()

  let compositionScore = 15
  const composition = text(brief.composition)
  if (composition.length < 8) {
    compositionScore = 0
    deductions.push('构图缺失或过短（-15）')
  } else {
    if (!POSITION_PATTERN.test(composition)) {
      compositionScore -= 5
      deductions.push('构图缺少主体方位（-5）')
    }
    if (!/\d/.test(composition)) {
      compositionScore -= 5
      deductions.push('构图缺少占比数字（-5）')
    }
  }

  let performanceScore = 20
  const expression = text(brief.expression)
  if (!expression || !FACE_PATTERN.test(expression)) {
    performanceScore -= 8
    deductions.push('表情缺少眉眼/嘴角/视线线索（-8）')
  }
  const action = text(brief.action)
  if (!action || !ACTION_DIRECTION_PATTERN.test(action)) {
    performanceScore -= 6
    deductions.push('动作缺少朝向/重心/互动（-6）')
  }
  const gesture = text(brief.gesture)
  if (!gesture) {
    performanceScore -= 6
    deductions.push('手势缺失（-6）')
  }

  let propsScore = 20
  const props = brief.props ?? []
  if (props.length < 2 || props.length > 3) {
    propsScore -= 10
    deductions.push(`道具数量需 2–3 个，当前 ${props.length} 个（-10）`)
  }
  for (const prop of props) {
    const name = prop.name.trim()
    const label = name || '未命名道具'
    if (!prop.position.trim() || !POSITION_PATTERN.test(prop.position)) {
      propsScore -= 5
      deductions.push(`道具「${label}」缺少方位（-5）`)
    }
    if (!prop.interaction.trim() || !INTERACTION_PATTERN.test(prop.interaction)) {
      propsScore -= 5
      deductions.push(`道具「${label}」缺少互动动作（-5）`)
    }
    if (!prop.occlusion.trim()) {
      propsScore -= 5
      deductions.push(`道具「${label}」缺少遮挡关系（-5）`)
    }
    if (name && isFillerPropName(name)) {
      propsScore -= 5
      deductions.push(`道具「${label}」属于通用古董填料（-5）`)
    }
  }
  propsScore = Math.max(0, propsScore)

  let environmentScore = 15
  if (text(brief.scene).length < 8) {
    environmentScore -= 6
    deductions.push('场景缺失或过短（-6）')
  }
  if (text(brief.landmark).length < 4) {
    environmentScore -= 5
    deductions.push('场景地标缺失或过短（-5）')
  }
  if ((brief.backgroundDetails ?? []).length < 2) {
    environmentScore -= 4
    deductions.push('背景陈设不足 2 项（-4）')
  }

  let foregroundScore = 10
  const foreground = text(brief.foreground)
  if (!foreground) {
    foregroundScore = 0
    deductions.push('前景遮挡缺失（-10）')
  } else {
    if (!POSITION_PATTERN.test(foreground)) {
      foregroundScore -= 5
      deductions.push('前景缺少方位（-5）')
    }
    if (!OCCLUSION_PATTERN.test(foreground)) {
      foregroundScore -= 5
      deductions.push('前景缺少遮挡/虚化关系（-5）')
    }
  }

  let lightingScore = 10
  const lighting = text(brief.lighting)
  if (!lighting) {
    lightingScore = 0
    deductions.push('光影缺失（-10）')
  } else {
    if (!LIGHT_DIRECTION_PATTERN.test(lighting)) {
      lightingScore -= 5
      deductions.push('光影缺少主光方向（-5）')
    }
    if (!LIGHT_TEMP_PATTERN.test(lighting)) {
      lightingScore -= 5
      deductions.push('光影缺少冷暖对比（-5）')
    }
  }

  let paletteScore = 5
  const palette = text(brief.palette)
  if (!palette) {
    paletteScore = 0
    deductions.push('本格色彩缺失（-5）')
  } else if (options.seriesPalette && !paletteInherits(palette, options.seriesPalette)) {
    paletteScore = 0
    deductions.push('色彩未继承系列 palette（-5）')
  }

  let changeScore = 5
  if (splitChangeItems(text(brief.characterChange)).length < 2) {
    changeScore -= 3
    deductions.push('人物变化少于 2 处（-3）')
  }
  if (!text(brief.companion)) {
    changeScore -= 2
    deductions.push('配角安排缺失（-2）')
  }

  const score =
    Math.max(0, compositionScore) +
    Math.max(0, performanceScore) +
    propsScore +
    Math.max(0, environmentScore) +
    Math.max(0, foregroundScore) +
    Math.max(0, lightingScore) +
    paletteScore +
    Math.max(0, changeScore)
  return { score: Math.max(0, Math.min(100, Math.round(score))), deductions }
}

/** 校验分镜重复、道具过载、景别/场景/光影/层次/情绪/人物/配角演出与分镜单薄问题。 */
export function validatePanelBriefs(
  briefs: PanelBriefItem[],
  options: ValidatePanelBriefOptions = {},
): PanelBriefIssues {
  const entries: Array<{
    index: number
    panel: 'top' | 'bottom'
    description: string
    descriptionText: string
    actionGesture: string
    expressionText: string
    actionText: string
    shot: string
    shotText: string
    staging: string
    stagingText: string
    scene: string
    sceneText: string
    landmarkText: string
    foreground: string
    foregroundText: string
    lighting: string
    lightingText: string
    layers: string
    layersText: string
    emotionBeat: string
    emotionBeatText: string
    storyAction: string
    storyActionText: string
    props: PanelProp[]
    characterChange: string
    characterChangeText: string
    companion: string
    companionText: string
    compositionText: string
    backgroundDetails: string[]
    paletteText: string
    legacy: boolean
  }> = []
  for (const item of briefs) {
    for (const panel of ['top', 'bottom'] as const) {
      const brief = item[panel]
      const shotText = (brief.shot ?? '').trim()
      const stagingText = (brief.staging ?? '').trim()
      const sceneText = (brief.scene ?? '').trim()
      const landmarkText = (brief.landmark ?? '').trim()
      const foregroundText = (brief.foreground ?? '').trim()
      const lightingText = (brief.lighting ?? '').trim()
      const layersText = (brief.layers ?? '').trim()
      const emotionBeatText = (brief.emotionBeat ?? '').trim()
      const storyActionText = (brief.storyAction ?? '').trim()
      const characterChangeText = (brief.characterChange ?? '').trim()
      const companionText = (brief.companion ?? '').trim()
      entries.push({
        index: item.index,
        panel,
        description: normalizeForCompare(brief.description),
        descriptionText: brief.description.trim(),
        actionGesture: normalizeForCompare(`${brief.action} ${brief.gesture}`),
        expressionText: brief.expression.trim(),
        actionText: brief.action.trim(),
        shot: normalizeForCompare(shotText),
        shotText,
        staging: normalizeForCompare(stagingText),
        stagingText,
        scene: normalizeForCompare(sceneText),
        sceneText,
        landmarkText,
        foreground: normalizeForCompare(foregroundText),
        foregroundText,
        lighting: normalizeForCompare(lightingText),
        lightingText,
        layers: normalizeForCompare(layersText),
        layersText,
        emotionBeat: normalizeForCompare(emotionBeatText),
        emotionBeatText,
        storyAction: normalizeForCompare(storyActionText),
        storyActionText,
        props: brief.props ?? [],
        characterChange: normalizeForCompare(characterChangeText),
        characterChangeText,
        companion: normalizeForCompare(companionText),
        companionText,
        compositionText: (brief.composition ?? '').trim(),
        backgroundDetails: (brief.backgroundDetails ?? []).map((value) => value.trim()).filter(Boolean),
        paletteText: (brief.palette ?? '').trim(),
        legacy: isLegacyPanelBrief(brief),
      })
    }
  }
  const hasRichnessFields = entries.some((entry) => entry.sceneText || entry.lightingText || entry.layersText)
  const hasDirectorFields = entries.some(
    (entry) =>
      Boolean(entry.landmarkText) ||
      Boolean(entry.foregroundText) ||
      Boolean(entry.emotionBeatText) ||
      Boolean(entry.storyActionText) ||
      Boolean(entry.characterChangeText) ||
      Boolean(entry.companionText) ||
      entry.props.length > 0 ||
      Boolean(entry.compositionText) ||
      entry.backgroundDetails.length > 0 ||
      Boolean(entry.paletteText),
  )
  const enforceRichness = options.enforceRichness ?? (hasRichnessFields || hasDirectorFields)
  const enforceDirectorFields = options.enforceDirectorFields ?? hasDirectorFields
  const parent: number[] = entries.map((_, index) => index)
  const find = (value: number): number => {
    const direct = parent[value]
    if (direct === undefined || direct === value) return value
    const root = find(direct)
    parent[value] = root
    return root
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }
  const reasons = new Map<number, string>()
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i]
      const b = entries[j]
      if (!a || !b) continue
      const descriptionScore = bigramDice(a.description, b.description)
      const actionScore = bigramDice(a.actionGesture, b.actionGesture)
      const storyScore = enforceDirectorFields ? bigramDice(a.storyAction, b.storyAction) : 0
      if (descriptionScore >= 0.82 || actionScore >= 0.82 || storyScore >= 0.82) {
        union(i, j)
        const root = find(i)
        reasons.set(
          root,
          descriptionScore >= 0.82
            ? '画面描述高度相似'
            : actionScore >= 0.82
              ? '动作/手势高度相似'
              : '叙事动作高度相似',
        )
      }
    }
  }
  const groups = new Map<number, typeof entries>()
  for (const [index, entry] of entries.entries()) {
    const root = find(index)
    const list = groups.get(root) ?? []
    list.push(entry)
    groups.set(root, list)
  }
  const duplicateGroups: PanelBriefIssues['duplicateGroups'] = []
  for (const [root, group] of groups) {
    if (group.length < 2) continue
    const images = [...new Set(group.map((entry) => entry.index))].sort((a, b) => a - b)
    duplicateGroups.push({
      images,
      panels: group.map((entry) => ({ index: entry.index, panel: entry.panel })),
      reason: reasons.get(root) ?? '画面描述高度相似',
    })
  }
  const totalImages = new Set(briefs.map((item) => item.index)).size
  const threshold = Math.max(3, Math.ceil(totalImages * 0.5))
  const overusedProps: PanelBriefIssues['overusedProps'] = []
  const seenOverused = new Set<string>()
  for (const prop of FILLER_PROPS) {
    const images = briefs
      .filter((item) => `${item.top.description} ${item.bottom.description}`.includes(prop))
      .map((item) => item.index)
      .sort((a, b) => a - b)
    if (images.length >= threshold && !seenOverused.has(prop)) {
      overusedProps.push({ prop, images, count: images.length })
      seenOverused.add(prop)
    }
  }
  const structuredPropImages = new Map<string, { prop: string; images: Set<number> }>()
  for (const item of briefs) {
    for (const panel of ['top', 'bottom'] as const) {
      for (const prop of item[panel].props ?? []) {
        const name = prop.name.trim()
        const key = normalizeForCompare(name)
        if (!key) continue
        const entry = structuredPropImages.get(key) ?? { prop: name, images: new Set<number>() }
        entry.images.add(item.index)
        structuredPropImages.set(key, entry)
      }
    }
  }
  for (const entry of structuredPropImages.values()) {
    if (entry.images.size > 3 && !seenOverused.has(entry.prop)) {
      overusedProps.push({
        prop: entry.prop,
        images: [...entry.images].sort((a, b) => a - b),
        count: entry.images.size,
      })
      seenOverused.add(entry.prop)
    }
  }
  overusedProps.sort((a, b) => b.count - a.count)

  const repeatedShots: PanelBriefIssues['repeatedShots'] = []
  for (let index = 1; index < entries.length; index += 1) {
    const previous = entries[index - 1]
    const current = entries[index]
    if (!previous || !current || !previous.shot || !current.shot) continue
    if (previous.shot !== current.shot) continue
    repeatedShots.push({
      first: { index: previous.index, panel: previous.panel },
      second: { index: current.index, panel: current.panel },
      shot: current.shotText,
    })
  }

  const repeatedStagings: PanelBriefIssues['repeatedStagings'] = []
  const repeatedCompanions: PanelBriefIssues['repeatedCompanions'] = []
  const scanRuns = (
    field: 'staging' | 'companion',
    minRun: number,
  ): Array<{ panels: Array<{ index: number; panel: 'top' | 'bottom' }>; text: string }> => {
    const out: Array<{ panels: Array<{ index: number; panel: 'top' | 'bottom' }>; text: string }> = []
    let runStart = 0
    for (let index = 1; index <= entries.length; index += 1) {
      const previous = entries[index - 1]
      const current = entries[index]
      const same = Boolean(previous?.[field]) && current?.[field] === previous?.[field]
      if (same) continue
      const run = entries.slice(runStart, index)
      const first = run[0]
      if (first && run.length >= minRun && first[field]) {
        if (field === 'companion' && isNoCompanionText(first.companionText)) {
          runStart = index
          continue
        }
        out.push({
          panels: run.map((entry) => ({ index: entry.index, panel: entry.panel })),
          text: first[field === 'staging' ? 'stagingText' : 'companionText'],
        })
      }
      runStart = index
    }
    return out
  }
  for (const run of scanRuns('staging', 3)) repeatedStagings.push({ panels: run.panels, staging: run.text })
  if (enforceDirectorFields) {
    for (const run of scanRuns('companion', 4)) repeatedCompanions.push({ panels: run.panels, companion: run.text })
  }

  const fieldIssues: PanelFieldIssue[] = []
  const genericIssues: PanelFieldIssue[] = []
  const paletteIssues: PanelFieldIssue[] = []
  const legacyPanels: Array<{ index: number; panel: 'top' | 'bottom' }> = []
  const panelScores: Record<string, PanelScore> = {}
  const seenIssueKeys = new Set<string>()
  const pushIssue = (
    entry: { index: number; panel: 'top' | 'bottom' },
    field: string,
    code: string,
    message: string,
    bucket: 'field' | 'palette' = 'field',
  ) => {
    const key = `${entry.index}:${entry.panel}:${field}:${code}`
    if (seenIssueKeys.has(key)) return
    seenIssueKeys.add(key)
    const issue: PanelFieldIssue = { index: entry.index, panel: entry.panel, field, code, message }
    if (bucket === 'palette') paletteIssues.push(issue)
    else fieldIssues.push(issue)
  }
  for (const entry of entries) {
    const brief = briefs.find((item) => item.index === entry.index)?.[entry.panel] ?? emptyBrief()
    panelScores[`${entry.index}:${entry.panel}`] = scorePanelBrief(brief, { seriesPalette: options.seriesPalette })
    if (entry.legacy) legacyPanels.push({ index: entry.index, panel: entry.panel })
  }

  const sparsePanels: PanelBriefIssues['sparsePanels'] = []
  if (enforceRichness) {
    for (const entry of entries) {
      const missing: string[] = []
      const addMissing = (field: string, message: string, code = 'missing') => {
        missing.push(message)
        pushIssue(entry, field, code, message)
      }
      const descriptionLength = Array.from(entry.descriptionText).length
      if (descriptionLength < 40) addMissing('description', 'description 过短（应约 60–120 字）')
      if (descriptionLength > 160) addMissing('description', 'description 过长')
      if (entry.sceneText.length < 8) addMissing('scene', 'scene 缺失或过短')
      if (entry.lightingText.length < 6) addMissing('lighting', 'lighting 缺失或过短')
      if (!enforceDirectorFields && entry.layersText.length < 8) addMissing('layers', 'layers 缺失或过短')
      if (!entry.shotText) addMissing('shot', 'shot 缺失')
      if (!entry.stagingText) addMissing('staging', 'staging 缺失')
      if (enforceDirectorFields && !entry.legacy) {
        if (entry.landmarkText.length < 4) addMissing('landmark', 'landmark 缺失或过短')
        if (entry.foregroundText.length < 5) addMissing('foreground', 'foreground 缺失或过短')
        if (entry.emotionBeatText.length < 4) addMissing('emotionBeat', 'emotionBeat 缺失或过短')
        if (entry.storyActionText.length < 6) addMissing('storyAction', 'storyAction 缺失或过短')
        if (entry.characterChangeText.length < 4) addMissing('characterChange', 'characterChange 缺失或过短')
        if (entry.compositionText.length < 8) {
          addMissing('composition', 'composition 缺失或过短（需写主体位置/占比/焦点/桌面线）')
        }
        if (entry.backgroundDetails.length !== 2) {
          addMissing(
            'backgroundDetails',
            `backgroundDetails 需要恰好 2 个背景陈设（当前 ${entry.backgroundDetails.length} 个）`,
          )
        }
        if (!entry.paletteText) addMissing('palette', 'palette 缺失（写主色+点缀色）')
        if (entry.props.length < 2 || entry.props.length > 3) {
          addMissing('props', `props 需要 2–3 个互动道具（当前 ${entry.props.length} 个）`)
        } else {
          let propIssue = false
          for (const prop of entry.props) {
            const name = prop.name.trim() || '未命名道具'
            if (prop.name.trim().length < 2) {
              pushIssue(entry, 'props', 'propName', `道具「${name}」缺少名称`)
              propIssue = true
            }
            if (!prop.position.trim() || !POSITION_PATTERN.test(prop.position)) {
              pushIssue(entry, 'props', 'propPosition', `道具「${name}」缺少位置：写清在角色左侧/右侧/手中等具体方位`)
              propIssue = true
            }
            if (!prop.interaction.trim() || !INTERACTION_PATTERN.test(prop.interaction)) {
              pushIssue(entry, 'props', 'propInteraction', `道具「${name}」缺少互动动作：写清角色如何拿/扶/指/递/使用`)
              propIssue = true
            }
            if (!prop.occlusion.trim()) {
              pushIssue(entry, 'props', 'propOcclusion', `道具「${name}」缺少遮挡关系（无遮挡请写“无遮挡”）`)
              propIssue = true
            }
            if (isFillerPropName(prop.name)) {
              pushIssue(entry, 'props', 'propFiller', `道具「${name}」属于通用古董填料，请换成文案意象道具`)
              propIssue = true
            }
          }
          if (propIssue) missing.push('props 道具信息不完整（需名称/位置/互动/遮挡）')
        }
        if (!entry.companionText) addMissing('companion', 'companion 缺失（无配角请写“无额外配角”）')
        if (options.companionAllowed === false && !isNoCompanionText(entry.companionText)) {
          addMissing('companion', '当前角色不允许配角，companion 必须写“无额外配角”')
        }
        if (!FACE_PATTERN.test(entry.expressionText)) {
          addMissing('expression', 'expression 缺少眉眼/嘴角/视线等面部线索')
        }
        if (!ACTION_DIRECTION_PATTERN.test(entry.actionText)) {
          addMissing('action', 'action 缺少朝向、重心或道具互动')
        }
        if (entry.lightingText && !LIGHT_DIRECTION_PATTERN.test(entry.lightingText)) {
          pushIssue(entry, 'lighting', 'lightingDirection', 'lighting 缺少主光方向：写清从左/右/上/窗/灯等方向来')
        }
        if (entry.lightingText && !LIGHT_TEMP_PATTERN.test(entry.lightingText)) {
          pushIssue(entry, 'lighting', 'lightingTemp', 'lighting 缺少冷暖：写清暖光/冷光/冷暖对比')
        }
        if (entry.foregroundText && !POSITION_PATTERN.test(entry.foregroundText)) {
          pushIssue(entry, 'foreground', 'foregroundPosition', 'foreground 缺少方位：写清左下/右下/左上等位置')
        }
        if (entry.foregroundText && !OCCLUSION_PATTERN.test(entry.foregroundText)) {
          pushIssue(entry, 'foreground', 'foregroundOcclusion', 'foreground 缺少遮挡或虚化关系')
        }
        if (entry.storyActionText && !INTERACTION_PATTERN.test(entry.storyActionText)) {
          pushIssue(entry, 'storyAction', 'storyActionVerb', 'storyAction 缺少可见的互动动词')
        }
        if (entry.compositionText.length >= 8) {
          if (!POSITION_PATTERN.test(entry.compositionText)) {
            pushIssue(entry, 'composition', 'compositionPosition', 'composition 缺少主体方位（左/中/右）')
          }
          if (!/\d/.test(entry.compositionText)) {
            pushIssue(entry, 'composition', 'compositionRatio', 'composition 缺少占比数字（主体占插画区高度百分比）')
          }
        }
        const genericFields: Array<[string, string]> = [
          ['description', entry.descriptionText],
          ['composition', entry.compositionText],
          ['scene', entry.sceneText],
          ['landmark', entry.landmarkText],
          ['foreground', entry.foregroundText],
          ['lighting', entry.lightingText],
          ['storyAction', entry.storyActionText],
          ['emotionBeat', entry.emotionBeatText],
          ['characterChange', entry.characterChangeText],
          ['staging', entry.stagingText],
          ['companion', entry.companionText],
          ['palette', entry.paletteText],
        ]
        for (const [field, value] of genericFields) {
          const words = genericWordsIn(value)
          if (words.length === 0) continue
          const issue: PanelFieldIssue = {
            index: entry.index,
            panel: entry.panel,
            field,
            code: 'generic',
            message: `${field} 出现空洞词：${words.join('、')}，请换成具体名词/方位/动作`,
          }
          const key = `${issue.index}:${issue.panel}:${issue.field}:${issue.code}`
          if (!seenIssueKeys.has(key)) {
            seenIssueKeys.add(key)
            fieldIssues.push(issue)
            genericIssues.push(issue)
          }
        }
        if (options.seriesPalette && entry.paletteText && !paletteInherits(entry.paletteText, options.seriesPalette)) {
          pushIssue(entry, 'palette', 'paletteInherit', `palette 未继承系列色调（${options.seriesPalette}）`, 'palette')
        }
      }
      if (missing.length > 0) sparsePanels.push({ index: entry.index, panel: entry.panel, missing })
    }
  }

  const repeatedScenes: PanelBriefIssues['repeatedScenes'] = []
  const repeatedLighting: PanelBriefIssues['repeatedLighting'] = []
  const repeatedLayers: PanelBriefIssues['repeatedLayers'] = []
  const repeatedEmotions: PanelBriefIssues['repeatedEmotions'] = []
  const repeatedStoryActions: PanelBriefIssues['repeatedStoryActions'] = []
  const repeatedForegrounds: PanelBriefIssues['repeatedForegrounds'] = []
  const repeatedCharacterChanges: PanelBriefIssues['repeatedCharacterChanges'] = []
  if (enforceRichness) {
    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        const a = entries[i]
        const b = entries[j]
        if (!a || !b) continue
        if (a.scene && b.scene && bigramDice(a.scene, b.scene) >= 0.6) {
          repeatedScenes.push({
            first: { index: a.index, panel: a.panel },
            second: { index: b.index, panel: b.panel },
            scene: a.sceneText,
          })
        }
        if (a.lighting && b.lighting && bigramDice(a.lighting, b.lighting) >= 0.65) {
          repeatedLighting.push({
            first: { index: a.index, panel: a.panel },
            second: { index: b.index, panel: b.panel },
            lighting: a.lightingText,
          })
        }
        if (a.layers && b.layers && bigramDice(a.layers, b.layers) >= 0.65) {
          repeatedLayers.push({
            first: { index: a.index, panel: a.panel },
            second: { index: b.index, panel: b.panel },
            layers: a.layersText,
          })
        }
        if (enforceDirectorFields) {
          if (a.emotionBeat && b.emotionBeat && bigramDice(a.emotionBeat, b.emotionBeat) >= 0.8) {
            repeatedEmotions.push({
              first: { index: a.index, panel: a.panel },
              second: { index: b.index, panel: b.panel },
              emotion: a.emotionBeatText,
            })
          }
          if (a.storyAction && b.storyAction && bigramDice(a.storyAction, b.storyAction) >= 0.8) {
            repeatedStoryActions.push({
              first: { index: a.index, panel: a.panel },
              second: { index: b.index, panel: b.panel },
              action: a.storyActionText,
            })
          }
          if (a.foreground && b.foreground && bigramDice(a.foreground, b.foreground) >= 0.78) {
            repeatedForegrounds.push({
              first: { index: a.index, panel: a.panel },
              second: { index: b.index, panel: b.panel },
              foreground: a.foregroundText,
            })
          }
          if (a.characterChange && b.characterChange && bigramDice(a.characterChange, b.characterChange) >= 0.82) {
            repeatedCharacterChanges.push({
              first: { index: a.index, panel: a.panel },
              second: { index: b.index, panel: b.panel },
              change: a.characterChangeText,
            })
          }
        }
      }
    }
  }

  const sameCardConflicts: SameCardConflict[] = []
  for (const item of briefs) {
    const top = entries.find((entry) => entry.index === item.index && entry.panel === 'top')
    const bottom = entries.find((entry) => entry.index === item.index && entry.panel === 'bottom')
    if (!top || !bottom || top.legacy || bottom.legacy) continue
    const fields: string[] = []
    const reasons: string[] = []
    const topType = top.shotText.match(SHOT_TYPE_PATTERN)?.[0] ?? ''
    const bottomType = bottom.shotText.match(SHOT_TYPE_PATTERN)?.[0] ?? ''
    if (top.shotText && bottom.shotText && (top.shotText === bottom.shotText || (topType && topType === bottomType))) {
      fields.push('shot')
      reasons.push('上下格景别相同')
    }
    if (top.lightingText && bottom.lightingText) {
      const topDir = top.lightingText.match(/左|右|上|下|顶|逆|顺/)?.[0] ?? ''
      const bottomDir = bottom.lightingText.match(/左|右|上|下|顶|逆|顺/)?.[0] ?? ''
      const topTemp = top.lightingText.match(/暖|冷/)?.[0] ?? ''
      const bottomTemp = bottom.lightingText.match(/暖|冷/)?.[0] ?? ''
      if (topDir && bottomDir && topDir === bottomDir && topTemp && bottomTemp && topTemp === bottomTemp) {
        fields.push('lighting')
        reasons.push('上下格光影方向与冷暖相同')
      }
    }
    if (top.emotionBeat && bottom.emotionBeat && bigramDice(top.emotionBeat, bottom.emotionBeat) >= 0.6) {
      fields.push('emotionBeat')
      reasons.push('上下格情绪节拍雷同')
    }
    if (top.scene && bottom.scene && bigramDice(top.scene, bottom.scene) >= 0.6) {
      fields.push('scene')
      reasons.push('上下格场景雷同')
    }
    if (top.storyAction && bottom.storyAction && bigramDice(top.storyAction, bottom.storyAction) >= 0.6) {
      fields.push('storyAction')
      reasons.push('上下格叙事动作雷同')
    }
    if (fields.length > 0) {
      sameCardConflicts.push({
        index: item.index,
        fields,
        message: `第 ${item.index + 1} 张上下格需要拉开差异：${reasons.join('、')}`,
      })
    }
  }

  const messages: string[] = []
  for (const group of duplicateGroups) {
    messages.push(`第 ${group.images.map((index) => index + 1).join('、')} 张分镜重复（${group.reason}）`)
  }
  if (overusedProps.length > 0) {
    messages.push(
      `道具重复过多：${overusedProps
        .slice(0, 4)
        .map((item) => `${item.prop} ${item.count} 张`)
        .join('、')}`,
    )
  }
  for (const item of repeatedShots.slice(0, 6)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格景别/视角重复（${item.shot}）`,
    )
  }
  for (const item of repeatedStagings) {
    messages.push(
      `连续 ${item.panels.length} 格造型/配角完全相同（${item.panels.map((entry) => `第${entry.index + 1}张${entry.panel === 'top' ? '上' : '下'}格`).join('、')}：${item.staging}）`,
    )
  }
  for (const item of sparsePanels.slice(0, 6)) {
    messages.push(`第 ${item.index + 1} 张${item.panel === 'top' ? '上' : '下'}格分镜单薄：${item.missing.join('、')}`)
  }
  for (const item of repeatedScenes.slice(0, 4)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格场景高度相似（${item.scene}）`,
    )
  }
  for (const item of repeatedLighting.slice(0, 4)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格光影重复（${item.lighting}）`,
    )
  }
  for (const item of repeatedLayers.slice(0, 4)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格层次描述重复（${item.layers}）`,
    )
  }
  for (const item of repeatedEmotions.slice(0, 4)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格情绪节拍重复（${item.emotion}）`,
    )
  }
  for (const item of repeatedStoryActions.slice(0, 4)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格叙事动作重复（${item.action}）`,
    )
  }
  for (const item of repeatedForegrounds.slice(0, 4)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格前景遮挡重复（${item.foreground}）`,
    )
  }
  for (const item of repeatedCharacterChanges.slice(0, 4)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格人物变化重复（${item.change}）`,
    )
  }
  for (const item of repeatedCompanions) {
    messages.push(
      `连续 ${item.panels.length} 格配角完全相同（${item.panels.map((entry) => `第${entry.index + 1}张${entry.panel === 'top' ? '上' : '下'}格`).join('、')}：${item.companion}）`,
    )
  }
  for (const item of sameCardConflicts) {
    messages.push(item.message)
  }
  for (const issue of paletteIssues) {
    messages.push(`第 ${issue.index + 1} 张${issue.panel === 'top' ? '上' : '下'}格 ${issue.message}`)
  }
  for (const issue of fieldIssues.slice(0, 16)) {
    if (issue.code === 'missing') continue
    messages.push(`第 ${issue.index + 1} 张${issue.panel === 'top' ? '上' : '下'}格 ${issue.message}`)
  }
  return {
    ok:
      duplicateGroups.length === 0 &&
      overusedProps.length === 0 &&
      repeatedShots.length === 0 &&
      repeatedStagings.length === 0 &&
      sparsePanels.length === 0 &&
      repeatedScenes.length === 0 &&
      repeatedLighting.length === 0 &&
      repeatedLayers.length === 0 &&
      repeatedEmotions.length === 0 &&
      repeatedStoryActions.length === 0 &&
      repeatedForegrounds.length === 0 &&
      repeatedCharacterChanges.length === 0 &&
      repeatedCompanions.length === 0 &&
      fieldIssues.length === 0 &&
      sameCardConflicts.length === 0,
    duplicateGroups,
    overusedProps,
    repeatedShots,
    repeatedStagings,
    sparsePanels,
    repeatedScenes,
    repeatedLighting,
    repeatedLayers,
    repeatedEmotions,
    repeatedStoryActions,
    repeatedForegrounds,
    repeatedCharacterChanges,
    repeatedCompanions,
    fieldIssues,
    genericIssues,
    paletteIssues,
    sameCardConflicts,
    panelScores,
    legacyPanels,
    messages,
  }
}

function isCompleteBriefForGeneration(brief: PanelBrief): boolean {
  return Boolean(
    brief.description.trim() &&
      brief.expression.trim() &&
      brief.action.trim() &&
      brief.gesture.trim() &&
      (brief.scene ?? '').trim(),
  )
}

function parseBriefsStrict(raw: string, panels: PanelCopyInput[], label: string): PanelBriefItem[] {
  const byIndex = parseBriefMap(raw)
  const missing: number[] = []
  const result: PanelBriefItem[] = []
  for (const panel of panels) {
    const found = byIndex.get(panel.index)
    if (!found || !isCompleteBriefForGeneration(found.top) || !isCompleteBriefForGeneration(found.bottom)) {
      missing.push(panel.index + 1)
      continue
    }
    result.push(found)
  }
  if (missing.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `${label}缺少图片 ${missing.join('、')} 的完整上下格字段`,
    })
  }
  return result
}

function collectBriefProblemIndexes(issues: PanelBriefIssues): Set<number> {
  const problemIndexes = new Set<number>()
  for (const group of issues.duplicateGroups) for (const index of group.images) problemIndexes.add(index)
  for (const item of issues.overusedProps) for (const index of item.images) problemIndexes.add(index)
  for (const item of issues.repeatedShots) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedStagings) {
    for (const panel of item.panels) problemIndexes.add(panel.index)
  }
  for (const item of issues.sparsePanels) problemIndexes.add(item.index)
  for (const item of issues.repeatedScenes) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedLighting) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedLayers) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedEmotions) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedStoryActions) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedForegrounds) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedCharacterChanges) {
    problemIndexes.add(item.first.index)
    problemIndexes.add(item.second.index)
  }
  for (const item of issues.repeatedCompanions) {
    for (const panel of item.panels) problemIndexes.add(panel.index)
  }
  for (const item of issues.fieldIssues) problemIndexes.add(item.index)
  for (const item of issues.sameCardConflicts) problemIndexes.add(item.index)
  return problemIndexes
}

function panelKeyOf(index: number, panel: 'top' | 'bottom'): string {
  return `${index}:${panel}`
}

function fieldIssuesByPanel(issues: PanelBriefIssues): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>()
  for (const issue of issues.fieldIssues) {
    const key = panelKeyOf(issue.index, issue.panel)
    const set = map.get(key) ?? new Set<string>()
    set.add(issue.field)
    map.set(key, set)
  }
  return map
}

/** 分批生成两格分镜；重复/道具过载时追加修复调用，避免 30 张一次性输出被截断。 */
export async function buildPanelBriefs(input: BuildPanelBriefsInput): Promise<BuildPanelBriefsResult> {
  if (input.panels.length === 0) return { briefs: [], warnings: [] }
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成分镜提示词' })
  }

  const companionAllowed = input.companionAllowed ?? resolveCompanionPermission(input.character)
  const seriesPalette = input.seriesPlan?.palette
  const mode = input.mode ?? 'full'
  const targetKeys =
    input.targets && input.targets.length > 0
      ? new Set(input.targets.map((target) => panelKeyOf(target.index, target.panel)))
      : null
  const baseBriefs =
    input.existingBriefs && input.existingBriefs.length > 0
      ? input.panels.map((panel) => {
          const found = input.existingBriefs?.find((item) => item.index === panel.index)
          return found
            ? { index: panel.index, top: found.top, bottom: found.bottom }
            : { index: panel.index, top: emptyBrief(), bottom: emptyBrief() }
        })
      : null
  const panelsToGenerate = targetKeys
    ? input.panels.filter(
        (panel) => targetKeys.has(panelKeyOf(panel.index, 'top')) || targetKeys.has(panelKeyOf(panel.index, 'bottom')),
      )
    : input.panels
  if (panelsToGenerate.length === 0) return { briefs: baseBriefs ?? [], warnings: [] }

  const enrichFieldMap = new Map<string, Set<string> | null>()
  if (mode === 'enrich' && baseBriefs) {
    const baseIssues = validatePanelBriefs(baseBriefs, {
      enforceRichness: true,
      enforceDirectorFields: true,
      companionAllowed,
      seriesPalette,
    })
    const baseFields = fieldIssuesByPanel(baseIssues)
    for (const panel of panelsToGenerate) {
      for (const side of ['top', 'bottom'] as const) {
        const key = panelKeyOf(panel.index, side)
        if (targetKeys && !targetKeys.has(key)) continue
        const base = baseBriefs.find((item) => item.index === panel.index)?.[side]
        if (isLegacyPanelBrief(base)) {
          enrichFieldMap.set(key, null)
          continue
        }
        const edited = new Set(base?.editedFields ?? [])
        const allowed = new Set([...(baseFields.get(key) ?? [])].filter((field) => !edited.has(field)))
        enrichFieldMap.set(key, allowed)
      }
    }
    const hasWork = [...enrichFieldMap.values()].some((allowed) => allowed === null || allowed.size > 0)
    if (!hasWork) return { briefs: baseBriefs, warnings: [] }
  }

  const { chatJson } = await import('../openai/json.ts')
  const call = async (prompt: string, logLabel: string, panelsForParse: PanelCopyInput[]) => {
    const baseMaxTokens = Math.min(12000, Math.max(6000, panelsForParse.length * 2200))
    return chatJson(
      { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
      {
        model: ENDPOINTS.text.model,
        messages: [
          { role: 'system', content: '你只输出合法 JSON。不要改写文案，只输出分镜字段。' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.4,
        stream: true,
        extra: { thinking: { type: 'disabled' } },
      },
      {
        baseMaxTokens,
        maxMaxTokens: Math.min(24000, baseMaxTokens * 2),
        retryPrompt: `上次输出无法解析或缺少图片字段。请只输出完整 JSON 数组：${JSON_SCHEMA_LINE}，不要代码块。`,
        signal: input.signal,
        logLabel,
        connectTimeoutMs: 60_000,
        idleTimeoutMs: 180_000,
        parse: (raw) => parseBriefsStrict(raw, panelsForParse, logLabel),
      },
    )
  }

  const BATCH_SIZE = 6
  let generated: PanelBriefItem[] = []
  for (let start = 0; start < panelsToGenerate.length; start += BATCH_SIZE) {
    const batchPanels = panelsToGenerate.slice(start, start + BATCH_SIZE)
    const first = await call(
      buildBriefPrompt({
        ...input,
        panels: batchPanels,
        contextPanels: briefContextWindow(input.panels, batchPanels),
        existingBriefs: baseBriefs ?? undefined,
        mode,
      }),
      panelsToGenerate.length > BATCH_SIZE ? `分镜提示词 ${Math.floor(start / BATCH_SIZE) + 1}` : '分镜提示词',
      batchPanels,
    )
    generated = [...generated, ...first.data]
  }

  const applyGenerated = (current: PanelBriefItem, replacement: PanelBriefItem): PanelBriefItem => {
    const applyPanel = (panel: 'top' | 'bottom'): PanelBrief => {
      const key = panelKeyOf(replacement.index, panel)
      if (targetKeys && !targetKeys.has(key)) return current[panel]
      const base = current[panel]
      if (mode === 'enrich') {
        if (!enrichFieldMap.has(key)) return base
        const allowed = enrichFieldMap.get(key) ?? null
        if (allowed && allowed.size === 0) return base
        return mergeBrief(base, replacement[panel], {
          onlyFields: allowed ?? undefined,
          preserveFields: new Set(base.editedFields ?? []),
        })
      }
      return mergeBrief(base, replacement[panel], { replace: true })
    }
    return {
      index: replacement.index,
      top: applyPanel('top'),
      bottom: applyPanel('bottom'),
    }
  }

  let briefs: PanelBriefItem[]
  if (baseBriefs && (mode === 'enrich' || targetKeys)) {
    const byIndex = new Map(generated.map((item) => [item.index, item]))
    briefs = baseBriefs.map((item) => {
      const replacement = byIndex.get(item.index)
      return replacement ? applyGenerated(item, replacement) : item
    })
  } else {
    briefs = generated
  }

  const warnings: string[] = []
  const validate = () =>
    validatePanelBriefs(briefs, {
      enforceRichness: true,
      enforceDirectorFields: true,
      companionAllowed,
      seriesPalette,
    })
  let issues = validate()

  if (!issues.ok) {
    const problemIndexes = collectBriefProblemIndexes(issues)
    const problemPanels = panelsToGenerate.filter((panel) => problemIndexes.has(panel.index))
    if (problemPanels.length > 0) {
      try {
        for (let start = 0; start < problemPanels.length; start += BATCH_SIZE) {
          const chunk = problemPanels.slice(start, start + BATCH_SIZE)
          const onlyFields =
            mode === 'enrich'
              ? [
                  ...new Set(
                    chunk.flatMap((panel) =>
                      (['top', 'bottom'] as const).flatMap((side) => [
                        ...(enrichFieldMap.get(panelKeyOf(panel.index, side)) ?? new Set<string>()),
                      ]),
                    ),
                  ),
                ]
              : undefined
          const repair = await call(
            buildRepairPrompt(briefs, chunk, issues, input.seriesPlan, companionAllowed, {
              onlyFields,
              preserveNote: '保留已有合格字段与用户手改字段，只改问题字段。',
            }),
            problemPanels.length > BATCH_SIZE ? `分镜修复 ${Math.floor(start / BATCH_SIZE) + 1}` : '分镜修复',
            chunk,
          )
          const byIndex = new Map(repair.data.map((item) => [item.index, item]))
          briefs = briefs.map((item) => {
            const replacement = byIndex.get(item.index)
            if (!replacement || !problemIndexes.has(item.index)) return item
            return applyGenerated(item, replacement)
          })
        }
        issues = validate()
        if (!issues.ok) warnings.push(`分镜仍需人工检查：${issues.messages.join('；')}`)
      } catch (error) {
        if (input.signal?.aborted) throw error
        warnings.push(`分镜自动修复失败：${messageOf(error)}`)
      }
    }
  }

  if (isLimbLimitedCharacter(input.character)) {
    briefs = briefs.map((item) => ({
      index: item.index,
      top: adaptBriefForLimb(item.top),
      bottom: adaptBriefForLimb(item.bottom),
    }))
  }

  return { briefs, warnings }
}

const MERGE_STRING_FIELDS = [
  'description',
  'expression',
  'action',
  'gesture',
  'shot',
  'staging',
  'scene',
  'landmark',
  'foreground',
  'lighting',
  'layers',
  'emotionBeat',
  'storyAction',
  'characterChange',
  'companion',
  'composition',
  'palette',
] as const

export function mergeBrief(
  base: PanelBrief,
  patch: PanelBrief,
  options: { onlyFields?: Set<string>; preserveFields?: Set<string>; replace?: boolean } = {},
): PanelBrief {
  if (options.replace) {
    const next: PanelBrief = { ...patch }
    if (patch.legacy !== true) delete next.legacy
    return next
  }
  const merged: PanelBrief = { ...base }
  const allowed = (field: string) =>
    (!options.onlyFields || options.onlyFields.has(field)) && !(options.preserveFields?.has(field) ?? false)
  for (const key of MERGE_STRING_FIELDS) {
    if (!allowed(key)) continue
    const value = patch[key]
    if (typeof value === 'string' && value.trim()) merged[key] = value.trim()
  }
  if (allowed('props') && patch.props && patch.props.length > 0) merged.props = patch.props
  if (allowed('backgroundDetails') && patch.backgroundDetails && patch.backgroundDetails.length > 0) {
    merged.backgroundDetails = patch.backgroundDetails
  }
  if (patch.editedFields) merged.editedFields = patch.editedFields
  if (patch.legacy !== true) delete merged.legacy
  return merged
}

function adaptBriefForLimb(brief: PanelBrief): PanelBrief {
  return {
    ...brief,
    description: adaptLimbLimitedText(brief.description),
    action: adaptLimbLimitedText(brief.action),
    gesture: adaptLimbLimitedText(brief.gesture),
    staging: brief.staging ? adaptLimbLimitedText(brief.staging) : brief.staging,
    storyAction: brief.storyAction ? adaptLimbLimitedText(brief.storyAction) : brief.storyAction,
    characterChange: brief.characterChange ? adaptLimbLimitedText(brief.characterChange) : brief.characterChange,
  }
}

const LIMB_LIMITED_PATTERN = /无指|无手指|没有手指|鳍状|鳍手|蹄/

const FINGER_GESTURE_PATTERN =
  /托着?下巴|托下巴|托腮|握[^，。；、\s]{0,4}笔|握住|握着|握拳|按住|按着|按纸角|捂脸|捂嘴|合十|比数字|比耶|竖起?大拇指|手指|指尖|食指|拇指|掌心|手掌|双手|单手|一手|另一手|摊手/

export interface FingerGestureConflict {
  index: number
  panel: 'top' | 'bottom'
  words: string[]
}

/** 角色设定是否注明没有手指 / 鳍状手 / 蹄，手势需要按肢体结构调整。 */
export function isLimbLimitedCharacter(characterPrompt: string): boolean {
  return LIMB_LIMITED_PATTERN.test(characterPrompt)
}

export function findFingerGestureWords(text: string): string[] {
  const pattern = new RegExp(FINGER_GESTURE_PATTERN.source, 'g')
  return [...new Set(text.match(pattern) ?? [])]
}

/** 找出分镜中依赖人类手指的手势，用于提示按当前形象重新生成分镜。 */
export function findFingerGestureConflicts(briefs: PanelBriefItem[]): FingerGestureConflict[] {
  const conflicts: FingerGestureConflict[] = []
  for (const item of briefs) {
    for (const panel of ['top', 'bottom'] as const) {
      const brief = item[panel]
      const words = findFingerGestureWords(
        `${brief.description} ${brief.action} ${brief.gesture} ${brief.staging ?? ''} ${brief.storyAction ?? ''} ${brief.characterChange ?? ''}`,
      )
      if (words.length > 0) conflicts.push({ index: item.index, panel, words })
    }
  }
  return conflicts
}

/** 把依赖人类手指的动作/手势文本替换为无指角色可做的前肢动作。 */
export function adaptLimbLimitedText(text: string): string {
  return text
    .replace(/摊手[，,]?\s*掌心朝上/g, '双前肢向前摊开')
    .replace(/另一只手/g, '另一侧前肢')
    .replace(/一只手/g, '一侧前肢')
    .replace(/双手/g, '双前肢')
    .replace(/掌心朝上/g, '前肢向前摊开')
    .replace(/掌心|手掌/g, '前肢')
    .replace(/摊手/g, '双前肢向前摊开')
    .replace(/握拳/g, '前肢抵住')
    .replace(/前肢握(住|着)/g, '前肢贴住')
    .replace(/前肢按(住|着)/g, '前肢压住')
    .replace(/前肢抓(住)/g, '前肢扣住')
    .replace(/前肢捂(住)/g, '前肢遮住')
    .replace(/握住|握着/g, '前肢贴住')
    .replace(/按住|按着/g, '前肢压住')
    .replace(/抓住/g, '前肢扣住')
    .replace(/捂住/g, '前肢遮住')
    .replace(/伸手/g, '伸出前肢')
    .replace(/托着?下巴|托下巴|托腮/g, '前肢贴在脸侧')
    .replace(/手指|指尖|食指|拇指/g, '前肢')
}
