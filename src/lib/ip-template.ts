/**
 * 内置 IP 模板：把一套已经定型的角色与画风编译成可复用的生图 Prompt。
 *
 * 模板只锁定身份、服装、配色比例和画风；场景与动作是每张图唯一的变量，
 * 用来批量生产同一 IP 的系列插画而不跑形。
 */

export type IpTemplateId = 'goose-couple'

export interface IpTemplateCharacter {
  id: string
  label: string
  /** 角色身份、体型、脸部特征等不可变项（中文，用于 IP 库展示） */
  identity: string[]
  /** identity 的英文版，进入生图 Prompt */
  identityPrompt: string[]
  /** 符号化表情基调 */
  expression: string
  /** expression 的英文版，进入生图 Prompt */
  expressionPrompt: string
  /** 固定服装与配饰；每张图必须一致 */
  signature: string[]
  /** signature 的英文版，进入生图 Prompt */
  signaturePrompt: string[]
  /** 该角色占用的主色 */
  palette: string[]
}

export interface IpTemplateColorRule {
  hex: string
  name: string
  namePrompt: string
  ratio: string
  usage: string
  usagePrompt: string
}

export interface IpTemplateStyleLock {
  medium: string
  line: string
  shading: string
  background: string
  shadow: string
  textNote: string
  /** 进入生图 Prompt 的英文画风锁 */
  promptLines: {
    medium: string
    line: string
    shading: string
    background: string
    shadow: string
  }
  colorRules: IpTemplateColorRule[]
  negative: string[]
}

export interface IpTemplate {
  id: IpTemplateId
  version: number
  /** 固定发布时间：模板投影的 updatedAt 不能每次刷新都变化，否则组图方案会被误判过期 */
  updatedAt: number
  name: string
  summary: string
  characters: IpTemplateCharacter[]
  style: IpTemplateStyleLock
  /** 10 张里必须不变的内容 */
  invariants: string[]
  /** 每张图允许变化的内容 */
  mutable: string[]
  expressionSymbols: Array<{ symbol: string; meaning: string }>
  layout: {
    sheet: string
    scene: string
  }
}

export const GOOSE_COUPLE_TEMPLATE: IpTemplate = {
  id: 'goose-couple',
  version: 1,
  updatedAt: 1764547200000,
  name: '白鹅情侣',
  summary: '拟人白鹅情侣，鹅头人身；固定服装、领带、指甲和蝴蝶结，只换场景与动作。',
  characters: [
    {
      id: 'male-goose',
      label: '男鹅',
      identity: [
        '鹅头人身，白色羽毛头颈，橙黄色扁喙',
        '孔雀绿衬衫，紫色领带',
        '紫色指甲',
        '半垂眼 + 眼袋，表情是“我累了但我在乎”',
      ],
      identityPrompt: [
        'anthropomorphic goose head on a human body; white feathered head and neck; orange-yellow flat bill',
        'peacock-green shirt; purple necktie',
        'purple fingernails',
        'heavy-lidded eyes with under-eye bags; expression of "tired but still caring"',
      ],
      expression: '半垂眼 + 眼袋；疲惫但温柔',
      expressionPrompt: 'heavy-lidded eyes with under-eye bags; tired but gentle',
      signature: ['孔雀绿衬衫', '紫色领带', '紫指甲'],
      signaturePrompt: ['peacock-green shirt', 'purple necktie', 'purple fingernails'],
      palette: ['#3E8E7C 孔雀绿', '#7B4B94 紫色'],
    },
    {
      id: 'female-goose',
      label: '女鹅',
      identity: [
        '鹅头人身，白色羽毛头颈，橙黄色扁喙',
        '粉色毛衣，或粉格纹上衣',
        '粉色蝴蝶结',
        '粉紫色指甲',
        '眯眼笑 + 腮红',
      ],
      identityPrompt: [
        'anthropomorphic goose head on a human body; white feathered head and neck; orange-yellow flat bill',
        'pink sweater or pink plaid top',
        'pink bow',
        'pink-purple fingernails',
        'smiling squinted eyes with rosy cheeks',
      ],
      expression: '眯眼笑 + 腮红；温柔松弛',
      expressionPrompt: 'smiling squinted eyes with rosy cheeks; soft and warm',
      signature: ['粉毛衣/粉格纹', '粉蝴蝶结', '粉紫指甲'],
      signaturePrompt: ['pink sweater or pink plaid top', 'pink bow', 'pink-purple fingernails'],
      palette: ['#F2C3C6 灰粉', '#C9A6D6 粉紫'],
    },
  ],
  style: {
    medium: '水彩 + 彩铅，接近 80–90 年代欧美儿童绘本 / 钢笔淡彩',
    line: '褐色勾线，不是纯黑；抖动边、铅笔草稿感',
    shading: '硬边排线阴影，暖灰褐，没有冷灰',
    background: '米白奶油 #FBF8F0，不是纯白',
    shadow: '暖灰褐阴影，禁止冷灰、蓝灰',
    textNote: '除画面内明确要求的关键词外，不写任何文字、签名或水印',
    promptLines: {
      medium: "1980s–90s European/American children's picture-book pen-and-watercolor with colored-pencil texture",
      line: 'brown ink outlines, not pure black; slightly wobbly pencil-sketch edges',
      shading: 'hard-edged hatching shadows; warm gray-brown, no cold gray',
      background: 'warm cream #FBF8F0, never pure white',
      shadow: 'warm gray-brown shadows; no cold gray or blue-gray',
    },
    colorRules: [
      {
        hex: '#FBF8F0',
        name: '米白奶油',
        namePrompt: 'cream',
        ratio: '≈60%',
        usage: '底色、留白、羽毛高光',
        usagePrompt: 'background, negative space, feather highlights',
      },
      {
        hex: '#3E8E7C',
        name: '孔雀绿',
        namePrompt: 'peacock green',
        ratio: '与灰粉合计≈30%',
        usage: '男鹅衬衫等主体色块',
        usagePrompt: 'the male goose shirt and main body color blocks',
      },
      {
        hex: '#F2C3C6',
        name: '灰粉',
        namePrompt: 'dusty pink',
        ratio: '与孔雀绿合计≈30%',
        usage: '女鹅毛衣、蝴蝶结、腮红',
        usagePrompt: 'the female goose sweater, bow and blush',
      },
      {
        hex: '#C64600',
        name: '砖橙',
        namePrompt: 'brick orange',
        ratio: '≈10%',
        usage: '只给关键词和少量点缀，不铺大面积',
        usagePrompt: 'small key accents and keyword-like marks only, never large fills',
      },
    ],
    negative: [
      '纯黑硬边矢量线',
      '平滑数字渐变',
      '冷灰/蓝灰阴影',
      '纯白背景',
      '3D 渲染或塑料光泽',
      '日系动漫大眼',
      '写实人类皮肤与鼻唇',
      '商业吉祥物光泽',
      '服装、领带、指甲或蝴蝶结发生变化',
      '多余角色',
    ],
  },
  invariants: [
    '两位角色的脸、头身比例、羽毛和喙在每一张都保持一致',
    '男鹅孔雀绿衬衫、紫色领带、紫指甲不变',
    '女鹅粉毛衣/粉格纹、粉蝴蝶结、粉紫指甲不变',
    '褐色勾线、水彩彩铅质感、米白奶油底色不变',
    '配色比例不变：米白约 60%，孔雀绿+灰粉约 30%，砖橙约 10%',
  ],
  mutable: ['场景', '动作', '构图与镜头', '在锁定基调内的表情符号'],
  expressionSymbols: [
    { symbol: '爱心', meaning: '亲密、关心' },
    { symbol: '汗滴', meaning: '无语、疲惫' },
    { symbol: '放射惊叹线', meaning: '惊讶、警觉' },
    { symbol: '云朵气泡', meaning: '走神、想象' },
    { symbol: '螺旋焦虑', meaning: '焦虑、混乱' },
  ],
  layout: {
    sheet: '双人设定表：左列男鹅、右列女鹅；每列从上到下为中性头像、标志表情头像、正面全身。',
    scene: '单幅绘本插画；两位角色都完整入镜，场景服务于一个清楚的小情节。',
  },
}

const TEMPLATES: IpTemplate[] = [GOOSE_COUPLE_TEMPLATE]
const TEMPLATE_BY_ID = new Map<string, IpTemplate>(TEMPLATES.map((item) => [item.id, item]))

export function isIpTemplateId(value: unknown): value is IpTemplateId {
  return typeof value === 'string' && TEMPLATE_BY_ID.has(value)
}

export function getIpTemplate(id: IpTemplateId): IpTemplate {
  const template = TEMPLATE_BY_ID.get(id)
  if (!template) throw new Error(`未知 IP 模板：${id}`)
  return template
}

export function listIpTemplates(): IpTemplate[] {
  return TEMPLATES.map((template) => template)
}

/** 模板字段的中文投影，供 IP 库条目、组图和插画的文字 Prompt 复用。 */
export interface IpTemplateFields {
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  styleNote: string
}

export function templateToIpFields(template: IpTemplate): IpTemplateFields {
  return {
    name: template.name,
    brief: template.summary,
    appearance: template.characters
      .map((character) => `${character.label}：${character.identity.join('；')}`)
      .join('。'),
    outfit: template.characters
      .map((character) => `${character.label}：${character.signature.join(' + ')}`)
      .join('；'),
    colors: template.style.colorRules.map((rule) => `${rule.name} ${rule.hex} ${rule.ratio}`).join(' / '),
    personality: template.characters.map((character) => `${character.label}：${character.expression}`).join('；'),
    styleNote: `${template.style.line}；${template.style.medium}；${template.style.background}`,
  }
}

function characterLockLines(template: IpTemplate): string[] {
  return template.characters.map((character) => {
    const fixed = character.signaturePrompt.join(', ')
    return `- ${character.label}: ${character.identityPrompt.join('; ')}. Fixed outfit/props: ${fixed}. Expression baseline: ${character.expressionPrompt}.`
  })
}

/** 身份锁：角色、固定服装、不可变项。中英混合，保持模型可读。 */
export function buildTemplateIdentityBlock(template: IpTemplate): string {
  return [
    `[IP template] ${template.name} (v${template.version}) — ${template.summary}`,
    'Two recurring characters always appear together.',
    ...characterLockLines(template),
    `Must stay identical in every image: ${template.invariants.join('; ')}.`,
    `Only these may change: ${template.mutable.join(', ')}.`,
  ].join('\n')
}

/** 画风锁：线条、上色、底色、阴影和配色比例。 */
export function buildTemplateStyleBlock(template: IpTemplate): string {
  const palette = template.style.colorRules
    .map((rule) => `${rule.namePrompt} ${rule.hex} ${rule.ratio} — ${rule.usagePrompt}`)
    .join('; ')
  const lines = template.style.promptLines
  return [
    `[Visual style] ${lines.medium}.`,
    `Line: ${lines.line}.`,
    `Shading: ${lines.shading}; ${lines.shadow}.`,
    `Background: ${lines.background}.`,
    `Palette ratio: ${palette}.`,
    `Expression symbols: ${template.expressionSymbols.map((item) => `${item.symbol}（${item.meaning}）`).join('、')}；hand-drawn marginal marks only.`,
  ].join('\n')
}

export function buildTemplateNegativeBlock(template: IpTemplate): string {
  return `[Avoid] ${template.style.negative.join('; ')}.`
}

/** 插画模块的 Visual DNA 槽位：一段可直接替换小黑视觉 DNA 的文本。 */
export function buildTemplateVisualDna(template: IpTemplate): string {
  const lines = template.style.promptLines
  return [
    lines.medium,
    lines.line,
    lines.shading,
    lines.background,
    `Color ratio: ${template.style.colorRules.map((rule) => `${rule.namePrompt} ${rule.hex} ${rule.ratio}`).join('; ')}. Low-saturation warm palette with paper grain.`,
  ].join(' ')
}

/** 插画模块的 Constraints 槽位：只保留模板相关的硬约束。 */
export function buildTemplateConstraints(template: IpTemplate): string {
  return [
    'One single picture-book illustration with one clear little scene.',
    `Both characters must appear fully in frame: ${template.characters.map((item) => item.label).join(' and ')}.`,
    `Keep every fixed feature identical: ${template.invariants.join('; ')}.`,
    `Only vary: ${template.mutable.join(', ')}.`,
    `Avoid: ${template.style.negative.join('; ')}.`,
  ].join(' ')
}

/** 角色设定表：一次生成两位角色的双列设定表，作为后续参考图。 */
export function buildTemplateSheetPrompt(template: IpTemplate): string {
  return [
    `Create a character reference sheet (model sheet) for a recurring picture-book IP: ${template.name}.`,
    '',
    buildTemplateIdentityBlock(template),
    '',
    buildTemplateStyleBlock(template),
    '',
    'Layout: 2 columns × 3 rows. Left column: 男鹅. Right column: 女鹅. Row 1: head-and-shoulders neutral expression. Row 2: head-and-shoulders signature expression. Row 3: full-body front view.',
    'All six drawings depict the exact same two characters with identical face, proportions, outfits, tie, bow, nail colors and palette.',
    'Cream #FBF8F0 background, generous margins, no text, no labels, no watermark, no scene props, no extra characters.',
    '',
    buildTemplateNegativeBlock(template),
  ].join('\n')
}

export interface TemplateSceneOptions {
  /** 本张图的动作，只写动作，不重复服装 */
  action?: string
  /** 可选的符号表情，必须是模板允许的符号 */
  symbol?: string
  /** 画面内是否允许出现文字；默认不允许 */
  allowText?: boolean
}

/**
 * 单张系列插画 Prompt。
 * 场景和动作是唯一变量；服装、配色、画风全部从模板锁定。
 */
export function buildTemplateScenePrompt(
  template: IpTemplate,
  scene: string,
  options: TemplateSceneOptions = {},
): string {
  const action = options.action?.trim()
  const symbol = options.symbol?.trim()
  const sceneBlock = [
    `Scene: ${scene.trim() || '（缺少场景描述）'}`,
    action ? `Action: ${action}` : '',
    symbol ? `Expression symbol: ${symbol}（hand-drawn marginal mark, subtle）` : '',
    template.layout.scene,
    'Do not redesign the characters; the scene must not change their outfits, colors or body proportions.',
    options.allowText
      ? 'Only the explicitly requested Chinese text may appear; no other words, labels, captions or watermarks.'
      : 'No text, lettering, captions, labels or watermarks anywhere.',
  ]
    .filter(Boolean)
    .join('\n')
  return [
    'One single picture-book illustration.',
    buildTemplateIdentityBlock(template),
    buildTemplateStyleBlock(template),
    sceneBlock,
    buildTemplateNegativeBlock(template),
  ].join('\n\n')
}
