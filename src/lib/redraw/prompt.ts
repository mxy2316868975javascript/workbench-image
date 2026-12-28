/** 双格重绘的提示词拼装：固定复古图鉴风格 + 角色片段 + 单格插画简述。 */

import { REDRAW_COVER, REDRAW_GENERATION } from './template.ts'

export const DEFAULT_STYLE_PROMPT = `做旧羊皮纸背景：米黄偏赭，带纸张纤维、细小黑点、淡淡污渍和轻微磨损；画面四周是棕黑色手绘双线古典边框（两道细线，方角，带轻微手绘抖动）。
所有物件用 18–19 世纪自然史铜版画 / 老百科全书插画方式绘制：精细棕黑色墨线勾勒、密集交叉排线和点刻阴影、低饱和水彩 / 水粉淡彩上色（赭石、芥末黄、灰蓝、薰衣草紫、鼠尾草绿、砖红、旧金），有轻微立体感和投影，彼此错落叠放。
不要扁平矢量、不要光泽 3D、不要明亮饱和色、不要现代极简。`

export interface PanelPromptInput {
  characterPrompt: string
  /** 角色参考图数量，风格参考图排在它们后面 */
  characterRefCount: number
  brief: string
  expression?: string
  action?: string
  gesture?: string
  stylePrompt: string
  topBlankRatio?: number
  illustrationTopRatio?: number
}

/** 单格提示词：参考图编号、固定版式、留白比例、插画简述、角色表演和禁止项。 */
/** 单格提示词：参考图编号、固定版式、留白比例、角色表演（最高优先级）、插画简述和禁止项。 */
export function buildPanelPrompt(input: PanelPromptInput): string {
  const refs = input.characterRefCount > 1 ? `参考图 1–${input.characterRefCount}` : '参考图 1'
  const styleIndex = Math.max(1, input.characterRefCount) + 1
  const topBlank = Math.round((input.topBlankRatio ?? REDRAW_GENERATION.shortTopBlankRatio) * 100)
  const illustrationTop = Math.round((input.illustrationTopRatio ?? REDRAW_GENERATION.shortIllustrationTopRatio) * 100)
  const character = input.characterPrompt.trim() || '参考角色参考图'
  const brief = input.brief.trim() || '角色做出与文案相呼应的动作，周围错落摆放 3–5 个象征性复古图鉴物件'
  const clean = (value: string) => value.trim().replace(/[。；;\s]+$/g, '')
  const performance = [
    `表情：${clean(input.expression ?? '') || '与文案情绪一致、五官清晰可辨的表情'}`,
    `动作：${clean(input.action ?? '') || '与文案含义呼应、带明确身体朝向的动作'}`,
    `手势：${clean(input.gesture ?? '') || '按角色肢体结构完成清晰的指向或互动动作'}`,
  ].join('；')

  return [
    `${refs} 中的角色：${character}`,
    `参考图 ${styleIndex} 是复古博物图鉴风格参考：只借鉴它的墨线排线、水彩淡彩、低饱和土色配色和做旧羊皮纸质感，绝对不要画出参考图 ${styleIndex} 里的任何物件。`,
    '重新绘制一张横版单格插画，约 3:2 构图。',
    input.stylePrompt.trim() || DEFAULT_STYLE_PROMPT,
    `画面上方约 ${topBlank}% 的区域完全留空，只保留做旧羊皮纸底和边框，用于后期排版标题，不要写任何标题、文字、字母或数字；插画主体从画面高度约 ${illustrationTop}% 以下开始。`,
    `角色表演（最高优先级，覆盖角色参考图的默认表情、视线和姿势）：${performance}。`,
    '表情要求：必须通过眉毛、眼睛、嘴角、视线方向和头部角度把情绪画出来，不能只画成参考图的默认表情。',
    '动作要求：必须画出明确的面向 / 侧身 / 背对、身体前倾或后仰、重心高低以及与道具的互动，不要照搬参考图的站姿和看镜头。',
    '角色参考图只用于角色长相、比例、配色和标志物；不要沿用角色参考图的默认表情、正向站姿、视线方向和手部姿势。',
    '手势按角色实际肢体结构调整：没有手指的角色不要硬画人类手指，用鳍手、前肢、翅膀等完成指向、抵住、托起、环抱等动作。',
    `插画：${brief}`,
    '角色保留参考角色的比例与辨识特征，但用复古图鉴的墨线淡彩方式重绘。',
    '画面中不要出现任何可读文字、书页文字、标签文字、字母、数字、印章或水印。',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface CoverPromptInput {
  characterPrompt: string
  characterRefCount: number
  title: string
  subtitle?: string
  expression: string
  action: string
  gesture: string
  props: string[]
  composition: string
  stylePrompt: string
}

/** 额外封面提示词：竖版单格、大标题留白、角色主视觉与点击率表演。 */
export function buildCoverPrompt(input: CoverPromptInput): string {
  const refs = input.characterRefCount > 1 ? `参考图 1–${input.characterRefCount}` : '参考图 1'
  const styleIndex = Math.max(1, input.characterRefCount) + 1
  const topBlank = Math.round(REDRAW_COVER.generation.topBlankRatio * 100)
  const illustrationTop = Math.round(REDRAW_COVER.generation.illustrationTopRatio * 100)
  const character = input.characterPrompt.trim() || '参考角色参考图'
  const props = input.props
    .map((item) => item.trim())
    .filter(Boolean)
    .join('、')

  return [
    `${refs} 中的角色：${character}`,
    `参考图 ${styleIndex} 是复古博物图鉴风格参考：只借鉴它的墨线排线、水彩淡彩、低饱和土色配色和做旧羊皮纸质感，绝对不要画出参考图 ${styleIndex} 里的任何物件。`,
    '重新绘制一张竖版单格封面插画，约 3:4 构图；封面大标题后期叠加，画面不要出现文字。',
    input.stylePrompt.trim() || DEFAULT_STYLE_PROMPT,
    `画面上方约 ${topBlank}% 的区域完全留空，只保留做旧羊皮纸底和边框，用于后期排版封面大标题，不要写任何标题、文字、字母或数字；插画主体从画面高度约 ${illustrationTop}% 以下开始。`,
    `封面主视觉：${input.composition.trim() || '角色居中偏下，作为画面唯一主视觉，周围错落摆放象征性道具，视觉焦点清晰'}`,
    `角色表演（最高优先级，覆盖角色参考图的默认表情、视线和姿势）：表情：${input.expression.trim().replace(/[。；;\s]+$/g, '') || '与主题情绪一致的鲜明表情'}；动作：${input.action.trim().replace(/[。；;\s]+$/g, '') || '与主题相关的动作'}；手势：${input.gesture.trim().replace(/[。；;\s]+$/g, '') || '按角色肢体结构完成清晰指向或互动动作'}。`,
    '表情必须通过眉毛、眼睛、嘴角、视线方向和头部角度画出来；动作要画出身体朝向、前倾或后仰、重心高低和道具互动。',
    '角色参考图只用于角色长相、比例、配色和标志物；不要沿用角色参考图的默认表情、正向站姿、视线方向和手部姿势。',
    '手势按角色实际肢体结构调整：没有手指的角色不要硬画人类手指，用鳍手、前肢、翅膀等完成指向、抵住、托举、环抱等动作。',
    props ? `周围道具：${props}。` : '',
    '封面要求：一眼能看懂主题，角色表情夸张但自然、动作和手势有张力，道具与主题强相关，主体占比大，留白克制，不要堆得太满。',
    '角色保留参考角色的比例与辨识特征，但用复古图鉴的墨线淡彩方式重绘。',
    '画面中不要出现任何可读文字、书页文字、标签文字、字母、数字、印章或水印。',
  ]
    .filter(Boolean)
    .join('\n')
}

/** 文字描述生成形象参考图时用。 */
export function buildCharacterReferencePrompt(input: { name: string; description: string }): string {
  const name = input.name.trim() || '原创角色'
  const description = input.description.trim()
  return [
    '根据下面的角色描述，设计一张角色参考图，用于后续双格插画保持角色一致。',
    `角色：${name}`,
    `描述：${description}`,
    '画法：复古博物图鉴墨线淡彩，做旧羊皮纸背景，角色半身或全身正面居中，纯色浅背景。',
    '保留描述里的配色、服装、标志物和比例；不要出现任何文字、字母、数字、水印或印章。',
  ].join('\n')
}

/** 角色来源统一成一段可写进提示词的文字。 */
export function buildCharacterPromptText(input: {
  mode: 'card' | 'upload' | 'text'
  name: string
  description: string
  cardText?: string
}): string {
  const name = input.name.trim()
  const description = input.description.trim()
  if (input.mode === 'card') {
    const cardText = (input.cardText ?? '').trim()
    return [name, cardText].filter(Boolean).join('\n')
  }
  if (input.mode === 'upload') {
    return [name || '参考图角色', description || '外貌、配色、服装、标志物以参考图为准。'].join('\n')
  }
  return [name || '原创角色', description].filter(Boolean).join('\n')
}
