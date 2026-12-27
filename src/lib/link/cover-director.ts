/** 封面人物重排与画面升级：随机但贴合角色职能，并把原图元素清单升级成更细腻的生图提示。 */
import type { CoverSpec, CoverSpecBox } from './cover-spec.ts'
import { buildCoverStylePrompt } from './cover-style.ts'

export interface CoverCastCharacter {
  /** 对应 CoverSpec.characters[].id */
  id: string
  sourceName: string
  role: string
  appearance: string
  gender: string
  age: string
  hair: string
  outfit: string
  palette: string
  expression: string
  pose: string
  props: string[]
  mascot: string
  /** 双胞胎/双人组合角色（如双子座）：槽位内允许多一个同设定人物。 */
  duo?: boolean
}

export interface CoverCast {
  seed: number
  world: string
  characters: CoverCastCharacter[]
}

interface CastPool {
  world: string
  labels: {
    gender: string[]
    age: string[]
    appearance: string[]
    hair: string[]
    outfit: string[]
    palette: string[]
    expression: string[]
  }
}

const ANCIENT_POOL: CastPool = {
  world: '古风东方奇幻',
  labels: {
    gender: [
      '清冷少年',
      '明媚少女',
      '沉稳青年男子',
      '温婉青年女子',
      '英气女将',
      '儒雅书生',
      '灵动少年',
      '端庄贵女',
      '冷峻侠客',
      '明艳侠女',
      '清雅公子',
      '飒爽女侠',
    ],
    age: ['约 16-20 岁', '约 20-25 岁', '约 25-32 岁'],
    appearance: [
      '轮廓清秀、眼神有神、五官精致',
      '眉目舒展、神态自然、脸型柔和',
      '眉眼锋利、气场鲜明、五官立体',
      '面容温润、气质沉静、线条干净',
      '眼尾微挑、神情灵动、面部层次细腻',
      '鼻梁挺秀、唇形清晰、神态从容',
      '面部线条柔和、目光清亮、气质明净',
      '轮廓立体、眼神沉静、神情有故事感',
    ],
    hair: [
      '乌黑长发半束、玉冠固定',
      '高马尾配细簪、碎发利落',
      '双环髻配流苏、鬓角柔和',
      '银灰长发披肩、发尾微卷',
      '短束发配额饰、清爽干练',
      '墨发盘髻、点缀珍珠与花钿',
      '低束长发配发带、几缕碎发垂落',
      '栗棕长发编辫、发间缀小珠',
      '半披墨发配金属发冠、鬓发修齐',
      '齐肩黑发内扣、发尾轻束',
      '高髻配金步摇、发丝纹理清楚',
      '微卷长发松挽、一侧垂落肩前',
    ],
    outfit: [
      '层叠交领长袍，云纹刺绣与轻纱披帛',
      '窄袖劲装外罩软甲，织金暗纹和皮质腰带',
      '宽袖襦裙配披肩，衣缘绣花与流苏佩饰',
      '立领长衫配外袍，腰间悬玉佩与香囊',
      '轻便短打外披长氅，绑腿与护腕细节清楚',
      '对襟大袖礼服，肩部与袖口有繁复纹样',
      '交领短襦配高腰长裙，腰间系宫绦与珠链',
      '修身骑装外罩半臂，护肩与皮靴细节完整',
      '广袖长衫叠穿薄披风，衣摆绣暗纹与云气',
      '短袄配马面裙，扣饰与织金腰封层次丰富',
      '无袖外褂配交领中衣，臂钏与腕饰清楚',
      '长袍外披鹤氅，肩头与下摆纹样精细',
    ],
    palette: [
      '月白、黛青与少量朱砂红',
      '玄黑、鎏金与深红',
      '藕粉、浅青与暖米白',
      '绛紫、银灰与墨蓝',
      '松绿、米金与象牙白',
      '杏黄、赭石与青黛',
      '霜白、竹青与淡金',
      '鸦青、绯红与银白',
      '暖棕、米白与松石绿',
      '烟紫、月白与玫瑰金',
      '墨绿、砂金与米杏',
      '靛蓝、雪青与银灰',
    ],
    expression: [
      '神情专注、目光坚定',
      '嘴角含笑、机敏灵动',
      '沉静从容、若有所思',
      '神采飞扬、朝气十足',
      '安静温柔、眼神明亮',
      '自信笃定、眉眼舒展',
      '好奇灵动、表情鲜活',
      '克制沉稳、眼神清冷',
    ],
  },
}

const MODERN_POOL: CastPool = {
  world: '现代都市生活',
  labels: {
    gender: ['清爽少年', '利落少女', '都市青年男子', '都市青年女子', '精英男士', '知性女士'],
    age: ['约 20-25 岁', '约 25-32 岁', '约 30-38 岁'],
    appearance: ['五官干净、神态自然', '轮廓清晰、气质利落', '眉眼舒展、笑容亲和', '肤色自然、面部有真实质感'],
    hair: ['自然短发、刘海清爽', '及肩长发、发尾微卷', '低马尾、鬓角利落', '微卷短发、层次自然', '干练盘发、细节干净'],
    outfit: [
      '剪裁利落的通勤西装',
      '简约针织与长裤叠穿',
      '机能风外套配工装裤',
      '简洁衬衫配长裙',
      '运动休闲装与轻便配件',
      '质感风衣配基础内搭',
    ],
    palette: [
      '雾蓝、米白与浅灰',
      '焦糖、燕麦与深棕',
      '墨黑、银灰与一点亮色',
      '豆沙粉、暖白与浅卡其',
      '橄榄绿、米色与焦糖',
      '藏蓝、纯白与金属银',
    ],
    expression: [
      '神情自信、目光清晰',
      '松弛自然、嘴角微扬',
      '专注认真、表情克制',
      '亲和明亮、状态放松',
      '沉着笃定、气定神闲',
    ],
  },
}

const ANIME_POOL: CastPool = {
  world: '日系动漫幻想',
  labels: {
    gender: ['元气少年', '元气少女', '冷酷少年', '温柔少女', '可靠青年', '灵动少女'],
    age: ['约 15-18 岁', '约 18-22 岁', '约 22-28 岁'],
    appearance: ['大眼睛、表情生动、五官简洁', '眼神清亮、轮廓利落', '神态自信、五官立体', '笑容明朗、脸部线条柔和'],
    hair: ['利落短发带呆毛', '及腰长发高马尾', '蓬松卷发配发饰', '半长发遮住一侧额头', '挑染短发配护目镜'],
    outfit: [
      '学院制服配短披肩',
      '机能外套配飘带',
      '轻甲战斗服与腰带',
      '连帽长衫配围巾',
      '礼服式短外套与装饰扣',
      '宽松斗篷配短靴',
    ],
    palette: [
      '天蓝、米白与亮橙',
      '樱粉、奶白与深棕',
      '深夜蓝、银灰与荧光青',
      '酒红、黑色与金色',
      '薄荷绿、米白与珊瑚橙',
      '紫灰、浅金与白色',
    ],
    expression: [
      '斗志满满、眼神发亮',
      '淡定轻笑、神态从容',
      '认真专注、眉头微收',
      '开朗活泼、元气十足',
      '温柔坚定、目光柔和',
    ],
  },
}

const GENERIC_POOL: CastPool = {
  world: '通用精致插画',
  labels: {
    gender: ['年轻角色', '少年角色', '少女角色', '青年角色', '成熟角色'],
    age: ['约 18-24 岁', '约 24-30 岁', '约 30-40 岁'],
    appearance: [
      '轮廓清晰、五官精致、神态自然',
      '线条干净、气质鲜明、比例协调',
      '面部细节丰富、表情有层次',
      '体态舒展、轮廓利落',
    ],
    hair: ['层次短发', '柔顺长发', '干净束发', '微卷中发', '利落盘发'],
    outfit: [
      '简洁有层次的主体服装，配饰与职业职能相符',
      '利落外套与内搭，材质细节清楚',
      '贴合角色的制服式服装，配件完整',
      '轻便工作装束配功能性配件，结构清楚',
      '整洁日常便装与实用配饰',
    ],
    palette: [
      '暖米白、墨绿与金色点缀',
      '雾蓝、银灰与少量亮色',
      '深棕、焦糖与奶油白',
      '绛红、玄黑与暖金',
      '松石绿、米色与木棕',
      '藕紫、灰蓝与珍珠白',
    ],
    expression: [
      '神情专注、目光有神',
      '神情放松、嘴角微扬',
      '温和从容、眼神明亮',
      '坚定自信、状态饱满',
      '灵动俏皮、表情自然',
    ],
  },
}

function detectWorld(spec: CoverSpec): CastPool {
  const roleText = spec.characters
    .map((character) => [character.role, character.name, character.description, character.props.join(' ')].join(' '))
    .join(' ')
  const text = `${spec.style.artStyle} ${spec.style.mood} ${spec.style.texture} ${spec.background}`
  if (
    /现代|都市|职场|写实摄影|街拍|时尚|科技|产品|厨师|护士|医生|施工|工程|办公|白领|销售|房产|摊贩|外卖|快递|教师|老师|警察|司机|店员|收银|服务员|工人|保安|维修|清洁|厨师|律师|会计/.test(
      `${text} ${roleText}`,
    )
  ) {
    return MODERN_POOL
  }
  if (/二次元|日系|动漫|漫画|动画|赛璐璐/.test(text)) return ANIME_POOL
  if (/古风|国风|汉服|古装|仙侠|武侠|工笔|水墨|东方|中式|宫廷|江湖|朝代|唐|宋|明|清/.test(text)) {
    return ANCIENT_POOL
  }
  return GENERIC_POOL
}

/** 确定性 FNV-1a + mulberry32：同 seed 可复现，换 seed 整组换人。 */
function hashSeed(seed: number, salt: string): number {
  let hash = (2166136261 ^ Math.trunc(seed)) >>> 0
  for (let index = 0; index < salt.length; index += 1) {
    hash ^= salt.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function pickUnique(values: string[], seed: number, salt: string, used: Set<string>): string {
  if (values.length === 0) return ''
  const random = mulberry32(hashSeed(seed, salt))
  for (let attempt = 0; attempt < values.length * 2; attempt += 1) {
    const candidate = values[Math.floor(random() * values.length)] ?? values[0] ?? ''
    if (!used.has(candidate)) {
      used.add(candidate)
      return candidate
    }
  }
  const fallback = values[Math.floor(random() * values.length)] ?? values[0] ?? ''
  used.add(fallback)
  return fallback
}

export function buildCoverCast(spec: CoverSpec, seed: number): CoverCast {
  const pool = detectWorld(spec)
  const used = {
    appearance: new Set<string>(),
    hair: new Set<string>(),
    outfit: new Set<string>(),
    palette: new Set<string>(),
    expression: new Set<string>(),
    gender: new Set<string>(),
  }
  const baseSeed = Number.isFinite(seed) ? Math.trunc(seed) : 1
  const characters: CoverCastCharacter[] = spec.characters.map((character, index) => {
    const salt = `${index}:${character.id}:${character.role}`
    const sourceLook = character.description.trim().slice(0, 320)
    const gender = pickUnique(pool.labels.gender, baseSeed, `${salt}:gender`, used.gender)
    const age =
      pool.labels.age[Math.floor(mulberry32(hashSeed(baseSeed, `${salt}:age`))() * pool.labels.age.length)] ?? ''
    const face = pickUnique(pool.labels.appearance, baseSeed, `${salt}:appearance`, used.appearance)
    const hair = sourceLook ? '' : pickUnique(pool.labels.hair, baseSeed, `${salt}:hair`, used.hair)
    const outfit = sourceLook || pickUnique(pool.labels.outfit, baseSeed, `${salt}:outfit`, used.outfit)
    const palette = sourceLook ? '' : pickUnique(pool.labels.palette, baseSeed, `${salt}:palette`, used.palette)
    const expression = pickUnique(pool.labels.expression, baseSeed, `${salt}:expression`, used.expression)
    return {
      id: character.id,
      sourceName: character.name,
      role: character.role,
      appearance: sourceLook ? `${gender}，${age}` : `${gender}，${age}，${face}`,
      gender,
      age,
      hair,
      outfit,
      palette,
      expression,
      pose: character.pose || '自然舒展、与角色身份和道具互动',
      props: character.props.slice(),
      mascot: character.mascot,
    }
  })
  return { seed: baseSeed, world: pool.world, characters }
}

export function boxPosition(box: CoverSpecBox): string {
  const centerX = box.x + box.width / 2
  const centerY = box.y + box.height / 2
  const horizontal = centerX < 0.36 ? '左侧' : centerX > 0.64 ? '右侧' : '中间'
  const vertical = centerY < 0.34 ? '上方' : centerY > 0.66 ? '下方' : '中部'
  return `${vertical}${horizontal}（x ${Math.round(box.x * 100)}%-${Math.round((box.x + box.width) * 100)}%，y ${Math.round(box.y * 100)}%-${Math.round((box.y + box.height) * 100)}%）`
}

export function castLine(
  cast: CoverCastCharacter | undefined,
  fallback: CoverSpec['characters'][number] | undefined,
): string {
  if (cast) {
    const extras = [
      cast.props.length > 0 ? `标志道具：${cast.props.join('、')}` : '',
      cast.mascot ? `绑定吉祥物：${cast.mascot}` : '',
      `动作：${cast.pose}`,
      `表情：${cast.expression}`,
    ].filter(Boolean)
    return [cast.appearance, cast.hair, cast.outfit, cast.palette ? `配色：${cast.palette}` : '', ...extras]
      .filter(Boolean)
      .join('；')
  }
  if (!fallback) return ''
  const extras = [
    fallback.description,
    fallback.pose ? `动作：${fallback.pose}` : '',
    fallback.props.length > 0 ? `道具：${fallback.props.join('、')}` : '',
    fallback.mascot ? `吉祥物：${fallback.mascot}` : '',
  ].filter(Boolean)
  return extras.join('；')
}

const GENERIC_COPY_WORDS = new Set(['标题', '主标题', '副标题', '系列', '期数', '文字', '正文'])
const QUOTED_COPY_PATTERN = /[「『“"《][^」』”"》]{1,80}[」』”"》]/g

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 从拆解描述的任意字段中清除标题/副标题等文案原文和引号片段，避免图片模型照着画字。 */
export function stripCoverCopy(text: string, forbidden: string[]): string {
  if (!text.trim()) return ''
  let out = text
  for (const raw of forbidden) {
    const token = raw.trim()
    if (token.length < 2 || GENERIC_COPY_WORDS.has(token)) continue
    out = out.split(token).join('')
    const compact = token.replace(/\s+/g, '')
    if (compact && compact !== token) {
      const pattern = Array.from(compact)
        .map((char) => escapeRegExp(char))
        .join('\\s*')
      out = out.replace(new RegExp(pattern, 'g'), '')
    }
  }
  out = out.replace(QUOTED_COPY_PATTERN, '')
  return out
    .replace(/\s+/g, ' ')
    .replace(/([，,；;])\s*(?:[，,；;]\s*)+/g, '$1')
    .replace(/^[，,；;。\s]+|[，,；;。\s]+$/g, '')
    .trim()
}

/** 视觉锚点置顶：参考原图最影响相似度的位置/占比/遮挡/色彩关系。 */
export function visualAnchorsLine(spec: CoverSpec, forbidden: string[] = []): string {
  if (spec.visualAnchors.length === 0) return ''
  const anchors = spec.visualAnchors.map((anchor) => stripCoverCopy(anchor, forbidden)).filter(Boolean)
  if (anchors.length === 0) return ''
  return `视觉锚点（最高优先级，必须保持）：${anchors.join('；')}。`
}

/** 画风指纹提示：默认封面风格优先；不向图片模型传递任何排版说明或文案。 */
export function styleFingerprintPrompt(spec: CoverSpec, styleNote?: string, forbidden: string[] = []): string {
  const detailFeatures = spec.style.detailFeatures.map((item) => stripCoverCopy(item, forbidden)).filter(Boolean)
  const negativeHints = spec.negativeHints.map((item) => stripCoverCopy(item, forbidden)).filter(Boolean)
  return [
    buildCoverStylePrompt(styleNote),
    detailFeatures.length > 0
      ? `可保留的内容细节（仅作为服饰、道具或场景细节，不改变上述画风）：${detailFeatures.join('；')}。`
      : '',
    negativeHints.length > 0 ? `额外避免：${negativeHints.join('；')}。` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface CoverPromptRewrite {
  scene: string
  fixes: string[]
}

/** 拼出封面完整插画提示：纯插画底图，画面零文字，所有文字由程序后期叠加。 */
export function buildCoverIllustrationPrompt(
  spec: CoverSpec,
  cast: CoverCast,
  styleNote?: string,
  forbiddenCopy: string[] = [],
  rewrite?: CoverPromptRewrite,
): string {
  const castById = new Map(cast.characters.map((item) => [item.id, item]))
  const forbidden = [
    ...new Set(
      [...forbiddenCopy, ...spec.texts.flatMap((text) => text.text.split(/\r?\n+/))]
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ]
  const clean = (value: string) => stripCoverCopy(value, forbidden)
  const lines: string[] = []
  lines.push(
    '最高优先级硬性要求：这张图是纯插画底图，画面任何位置都绝对不能出现任何中文、英文、数字、伪文字、书法字、标题、标签、招牌、标注、印章或签名；顶部标题区域只保留干净暖米白纸底留白，所有文字由后期程序单独叠加，画面里出现任何文字即判定失败。',
    `竖版 ${spec.aspectRatio || '3:4'} 参考风格手绘封面插画，整张画面重新绘制，绝不能复用任何原图像素或原图人物。全局世界观：${cast.world}。`,
  )
  lines.push(visualAnchorsLine(spec, forbidden))
  lines.push(styleFingerprintPrompt(spec, styleNote, forbidden))
  const rewriteScene = rewrite ? clean(rewrite.scene) : ''
  if (rewriteScene) {
    lines.push(`画面重写方案（优先落实，但不得删减角色/元素或添加文字）：${rewriteScene}。`)
  }
  const background = clean(spec.background)
  if (background) lines.push(`背景与底纹：${background}。`)
  const sceneRelations = spec.sceneRelations.map(clean).filter(Boolean)
  if (sceneRelations.length > 0) lines.push(`场景关系：${sceneRelations.join('；')}。`)
  if (spec.zones.length > 0) {
    lines.push('版式分区（严格按参考骨架的相对位置和面积）：')
    spec.zones.forEach((zone, index) => {
      const label = clean(zone.label)
      const description = clean(zone.description)
      lines.push(
        `- 区域 ${index + 1}${label ? `「${label}」` : ''}${boxPosition(zone.box)}：${description || '按整体画面气质细化，不添加任何文字'}`,
      )
    })
  }
  lines.push(
    `版式骨架图只用于锁定区域、站位、人数和元素数量：不要把骨架里的框线、占位色块、箭头或标记画进成图；成图必须是完整、连贯、细腻的封面插画。`,
  )
  if (spec.characters.length > 0) {
    lines.push(
      `人物要求：共 ${spec.characters.length} 个角色，一个都不能少、不能合并、不能重复；全部换新人，但职能、姿态、道具和吉祥物贴合原设定：`,
    )
    spec.characters.forEach((character, index) => {
      const castItem = castById.get(character.id)
      const role = clean(character.role)
      const castDescription = clean(castLine(castItem, character))
      lines.push(
        `- 角色 ${index + 1}${role ? `（原职能：${role}）` : ''}位于${boxPosition(character.box)}：${castDescription}。`,
      )
    })
  } else {
    lines.push('人物要求：本封面没有角色，不要把无关人物画进画面。')
  }
  if (spec.elements.length > 0) {
    lines.push(`必须全部出现的元素：共 ${spec.elements.length} 项，一个都不能少、不能替换或合并：`)
    spec.elements.forEach((element, index) => {
      const position = element.box ? `，位于${boxPosition(element.box)}` : ''
      const label = clean(element.label)
      const description = clean(element.description)
      lines.push(`- 元素 ${index + 1}${label ? `「${label}」` : ''}（${element.kind}）${position}：${description}`)
    })
  }
  const titleBox = spec.texts.find((text) => text.role === 'title')?.box
  lines.push(
    titleBox
      ? `顶部留白区：${boxPosition(titleBox)} 保持干净暖米白纸底留白，不要画人物、道具、纹理或任何文字压住；整张插画任何位置都不得出现文字、字母、数字、伪文字、标题、标签、招牌、印章或签名。`
      : '整张插画任何位置都不得出现文字、字母、数字、伪文字、标题、标签、招牌、印章或签名。',
  )
  const rewriteFixes = (rewrite?.fixes ?? []).map(clean).filter(Boolean)
  if (rewriteFixes.length > 0) {
    lines.push(`本次重绘修正重点（必须逐项落实，不能遗漏）：${rewriteFixes.join('；')}。`)
  }
  lines.push(
    `画面升级目标（必须做到，且不得删减以上角色和元素）：${spec.richnessTargets.map(clean).filter(Boolean).join('；')}。`,
    `手绘扁平插画密度要求：粗黑闭合轮廓线、平涂暖色块配少量简洁阴影；围绕主题安排多人物/职业或生活场景与放大前景道具拼贴，人物表情和动作生动、前后错落，形成前景/中景/背景层次；细节丰富但主次清楚，不要极简纯色背景或大面积空白；整张图必须是连贯的一幅插画，不要贴纸式人物拼贴、分离的卡片或格子分区。`,
    '清晰度硬约束：每个角色轮廓完整、五官清晰、眼神和发丝可辨；在既有分区和标题区不变的前提下允许自然前后景遮挡与人物错落，但每个角色的脸、关键动作和标志道具必须清晰可辨，不互相遮脸、不合并重复、不孤立悬浮；主体与背景分离清楚，面部与肢体结构准确。',
    spec.qualityGaps.map(clean).filter(Boolean).length > 0
      ? `避免问题：${spec.qualityGaps.map(clean).filter(Boolean).join('；')}。`
      : '',
    '负面约束：不要省略任何角色或元素，不要出现任何文字、汉字、字母、数字、伪文字、书法字、标题、招牌、标签、包装字、屏幕字、印章文字或水印，不要画竖排标签、角色名牌、文字卡片、标签底框、圆角卡片、边框、分格或漫画格，不要把版式骨架的线条画进成图；不要水彩晕染、彩铅颗粒、厚涂油画、日系动漫、二次元大眼、网游立绘、写实照片、3D 渲染、霓虹高饱和色；不要模糊、低清晰度、分辨率不足、五官糊成一团、面部融化、肢体粘连、多手多脚、重复人物、拥挤混乱构图。',
  )
  return lines.filter(Boolean).join('\n')
}

export interface CoverAuditResult {
  matched: boolean
  missing: string[]
  issues: string[]
}

function parseAuditList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (typeof item === 'string') return item.trim()
      if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
        const record = item as Record<string, unknown>
        const label = typeof record.label === 'string' ? record.label.trim() : ''
        const reason = typeof record.reason === 'string' ? record.reason.trim() : ''
        const id = typeof record.id === 'string' ? record.id.trim() : ''
        return [id, label, reason].filter(Boolean).join('：') || JSON.stringify(record)
      }
      return ''
    })
    .flatMap((item) =>
      item
        ? item
            .split(/\n+/)
            .map((line) => line.trim())
            .filter(Boolean)
        : [],
    )
    .filter(Boolean)
    .slice(0, limit)
}

export function parseCoverAudit(value: unknown): CoverAuditResult {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { matched: false, missing: ['审核结果无法解析'], issues: [] }
  }
  const record = value as Record<string, unknown>
  const missing = parseAuditList(record.missing, 20)
  const issues = parseAuditList(record.issues, 20)
  const matched = missing.length === 0
  return { matched, missing, issues }
}

/** 审核门禁：主标题/文字污染/缺人缺元素等硬性问题未通过时返回阻断原因，空串表示通过。 */
export function coverAuditGate(audit: CoverAuditResult | null): string {
  if (!audit) return '封面插画审核未完成，未合成文字'
  if (audit.matched) return ''
  const reasons = audit.missing.slice(0, 4).join('；')
  return `封面插画审核未通过（${reasons || '存在文字污染或元素缺失'}），未合成文字`
}

/** 审核清单纯函数：列出禁止文案与高风险区域，便于测试与复用。 */
export function buildCoverAuditChecklist(input: {
  spec: CoverSpec
  cast: CoverCast
  styleNote?: string
  forbiddenCopy?: string[]
}): string {
  const castById = new Map(input.cast.characters.map((item) => [item.id, item]))
  const forbidden = [
    ...new Set(
      [...(input.forbiddenCopy ?? []), ...input.spec.texts.map((text) => text.text)]
        .flatMap((text) => text.split(/\r?\n+/))
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ]
  return [
    '审核对象：尚未叠加程序文字的纯插画底图，必须完全无任何文字。',
    `封面风格要求：${buildCoverStylePrompt(input.styleNote)}`,
    forbidden.length > 0
      ? `禁止出现在底图任何位置的文案（完整、部分、变形、仿写均视为文字污染并写进 missing）：${forbidden.map((text) => `「${text}」`).join('、')}`
      : '底图禁止出现任何文字；本次没有允许出现的文案。',
    '重点排查区域：顶部标题区、副标题/系列/期数预留区、四角、人物名牌、包装、招牌、屏幕、对话框、印章位置。',
    `背景与内容参考（画风按封面风格要求）：${input.spec.background || '按原图内容骨架'}`,
    `人物清单（共 ${input.spec.characters.length} 个）：`,
    ...input.spec.characters.map((character, index) => {
      const castItem = castById.get(character.id)
      return `- 角色 ${index + 1} ${character.id}：职能 ${character.role}；${castLine(castItem, character)}；位置 ${boxPosition(character.box)}`
    }),
    `元素清单（共 ${input.spec.elements.length} 项）：`,
    ...input.spec.elements.map(
      (element, index) => `- 元素 ${index + 1} ${element.id}「${element.label}」：${element.description}`,
    ),
    `标题留白区（程序叠字前必须完全干净、无任何文字）：${input.spec.texts.map((text) => boxPosition(text.box)).join('；') || '无'}`,
    `richnessTargets：${input.spec.richnessTargets.join('；')}`,
  ].join('\n')
}
