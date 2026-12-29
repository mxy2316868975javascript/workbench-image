/** 双格重绘的提示词拼装：固定复古图鉴风格 + 角色片段 + 单格插画简述。 */

function isNoCompanionText(value: string): boolean {
  const text = value.replace(/\s+/g, '').replace(/[。.！!]+$/u, '')
  if (!text) return true
  if (/^none$/i.test(text) || /^nocompanion$/i.test(text)) return true
  return /^(?:无|没有)(?:额外|第二|其他)?(?:配角|角色|跟班|人物|第二角色)?(?:[（(].*)?$/.test(text)
}

export const DEFAULT_STYLE_PROMPT = `做旧羊皮纸背景：米黄偏赭，带纸张纤维、细小黑点、淡淡污渍和轻微磨损。整幅插画直接画在连续羊皮纸上，四周古典双线外边框由后期模板统一绘制，画面内部不要再画任何边框。
所有物件用 18–19 世纪自然史铜版画 / 老百科全书插画方式绘制：精细棕黑色墨线勾勒、密集交叉排线和点刻阴影、低饱和水彩 / 水粉淡彩上色（赭石、芥末黄、灰蓝、薰衣草紫、鼠尾草绿、砖红、旧金），有轻微立体感和投影，彼此错落叠放。
画面内禁止出现内嵌圆角画框、奶油色卡纸、米色标题带、白色相框边、拍立得白边、横幅或分隔线；不要扁平矢量、不要光泽 3D、不要厚涂高光、不要明亮饱和色、不要现代极简。`

import type { PanelProp } from './briefs.ts'

export interface PanelPromptInput {
  characterPrompt: string
  /** 角色参考图数量，风格参考图排在它们后面 */
  characterRefCount: number
  brief: string
  expression?: string
  action?: string
  gesture?: string
  shot?: string
  composition?: string
  staging?: string
  scene?: string
  landmark?: string
  foreground?: string
  backgroundDetails?: string[]
  lighting?: string
  palette?: string
  layers?: string
  emotionBeat?: string
  storyAction?: string
  props?: Array<PanelProp | string>
  characterChange?: string
  companion?: string
  /** 本格原始文案；仅作为画面语义参考，不绘制成文字 */
  copyText?: string
  feedback?: string
  stylePrompt: string
  /** false 时表示角色自带画风，不附带工作流风格参考图 */
  styleReference?: boolean
}

function multiRefLine(characterRefCount: number): string {
  return characterRefCount > 1
    ? '多张角色参考图是同一角色的封面、三视图设定板或表情动作设定板，不是多个角色；保持头身比、五官、配色、鳍尾结构和印花一致，优先以三视图设定板为准，不要拆成多个角色或平均混合。'
    : ''
}

function styleReferenceLine(useStyleReference: boolean, styleIndex: number): string {
  return useStyleReference
    ? `参考图 ${styleIndex} 是复古博物图鉴风格参考：只借鉴它的墨线排线、水彩淡彩、低饱和土色配色和做旧羊皮纸质感，绝对不要画出参考图 ${styleIndex} 里的任何物件、内框或卡片排版。`
    : '角色参考图只约束角色造型、特征与配色；不使用额外风格参考图，严格按下面的风格段绘制，禁止沿用参考图的亮面 3D、厚涂高光、圆角画框或卡片样式。'
}

function stylePriorityLine(useStyleReference: boolean): string {
  return useStyleReference
    ? '画风、材质表现和旧纸质感以风格段为准；角色参考图只用于角色外形、配色和标志物，不要沿用角色参考图的亮面 3D/厚涂/圆角卡片画风；插画直接画在连续羊皮纸上。'
    : '画风与材质表现以风格段为准；插画直接画在连续羊皮纸上，不再绘制内嵌圆角框、奶油卡纸或米色标题带；角色设定里的配色、服装、标志物和禁改项只约束角色本身，不要覆盖整体画风。'
}

function finalStyleLine(useStyleReference: boolean): string {
  return useStyleReference
    ? '角色保留参考角色的比例与辨识特征，但用复古图鉴的墨线淡彩方式直接画在羊皮纸上，不要亮面 3D、不要内嵌圆角画框或奶油卡纸。'
    : '角色与插画严格按风格段直接绘制在连续羊皮纸上，不要另加内嵌圆角画框/奶油卡纸；保持参考图角色的比例、造型、配色和标志物，不要改成其他画风。'
}

/** 单格提示词：参考图编号、固定版式、画面导演块、表演与禁止项。 */
export function buildPanelPrompt(input: PanelPromptInput): string {
  const refs = input.characterRefCount > 1 ? `参考图 1–${input.characterRefCount}` : '参考图 1'
  const styleIndex = Math.max(1, input.characterRefCount) + 1
  const character = input.characterPrompt.trim() || '参考角色参考图'
  const brief =
    input.brief.trim() || '角色与 2–3 个服务语义的道具互动，画面包含具体环境背景、前景遮挡或背景纵深以及明确光影。'
  const clean = (value: string) => value.trim().replace(/[。；;\s]+$/g, '')
  const useStyleReference = input.styleReference !== false
  const performance = [
    `表情：${clean(input.expression ?? '') || '与文案情绪一致、五官清晰可辨的表情'}`,
    `动作：${clean(input.action ?? '') || '与文案含义呼应、带明确身体朝向的动作'}`,
    `手势：${clean(input.gesture ?? '') || '按角色肢体结构完成清晰的指向或互动动作'}`,
  ].join('；')

  const companionRaw = clean(input.companion ?? '')
  const companionLine =
    companionRaw.length > 0
      ? isNoCompanionText(companionRaw)
        ? `配角调度：本格不要出现额外角色、小动物或小精灵（${companionRaw}）；参考图中未出现配角不影响本格。`
        : `配角调度：必须出现配角——${companionRaw}；配角体型约为主角 1/3，必须与主角或道具发生明确互动，不能只漂浮微笑；不得遮挡主体、固定标志物和顶部叠字区。参考图中未出现配角不表示禁止配角，以本格指令为准。`
      : '配角调度：按角色许可决定是否加入小配角；若加入必须与主角或道具发生明确互动，不得遮挡主体和固定标志物。'
  const cap = (value: string, max: number) => Array.from(value).slice(0, max).join('')
  const promptProps: PanelProp[] = (input.props ?? [])
    .map((item) => {
      if (typeof item === 'string') return { name: item.trim(), position: '', interaction: '', occlusion: '' }
      return {
        name: item.name.trim(),
        position: item.position.trim(),
        interaction: item.interaction.trim(),
        occlusion: item.occlusion.trim(),
      }
    })
    .filter((item) => item.name)
  const propLines = promptProps
    .map((prop, index) => {
      const positionText = prop.position
        ? /^(?:位于|在)/.test(prop.position)
          ? prop.position
          : `位于${prop.position}`
        : ''
      const parts = [
        positionText,
        prop.interaction ? `与角色互动：${prop.interaction}` : '',
        prop.occlusion ? `遮挡关系：${prop.occlusion}` : '',
      ].filter(Boolean)
      return `${index + 1}. ${cap(prop.name, 24)}${parts.length > 0 ? `：${parts.join('；')}` : ''}`
    })
    .join('\n')
  const backgroundText = (input.backgroundDetails ?? [])
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join('、')
  const shotText = cap(clean(input.shot ?? ''), 40)
  const compositionText = cap(clean(input.composition ?? ''), 60)
  const sceneText = cap(clean(input.scene ?? ''), 60)
  const landmarkText = cap(clean(input.landmark ?? ''), 50)
  const foregroundText = cap(clean(input.foreground ?? ''), 60)
  const lightingText = cap(clean(input.lighting ?? ''), 60)
  const paletteText = cap(clean(input.palette ?? ''), 50)
  const storyActionText = cap(clean(input.storyAction ?? ''), 60)
  const emotionBeatText = cap(clean(input.emotionBeat ?? ''), 50)
  const characterChangeText = cap(clean(input.characterChange ?? ''), 60)
  const stagingText = cap(clean(input.staging ?? ''), 60)
  const layersText =
    clean(input.layers ?? '') ||
    [
      foregroundText ? `前景${foregroundText}` : '',
      sceneText ? `中景${sceneText}` : '',
      backgroundText ? `背景${backgroundText}` : '',
    ]
      .filter(Boolean)
      .join('；')
  const copyLine = clean(input.copyText ?? '')
  const director = [
    copyLine ? `文案语义（只用于理解画面主题和情绪，绝对不要画成文字）：${cap(copyLine, 300)}` : '',
    `画面简述：${cap(brief, 160)}。`,
    `镜头与构图：${[shotText, compositionText].filter(Boolean).join('；') || '全身或七分身，主体位于画面一侧，景别与相邻画面有变化'}。`,
    `角色表演（最高优先级，覆盖角色参考图的默认表情、视线和姿势）：${performance}。`,
    '表情要求：必须通过眉毛、眼睛、嘴角、视线方向和头部角度把情绪画出来，不能只画成参考图的默认表情。',
    '情绪要求：情绪必须匹配本格情绪节拍；除非文案明确轻快搞笑，禁止所有格都画成张嘴大笑或看镜头。',
    '动作要求：必须画出明确的面向 / 侧身 / 背对、身体前倾或后仰、重心高低以及与道具的互动，不要照搬参考图的站姿和看镜头。',
    '角色参考图只用于角色长相、比例、配色和标志物；不要沿用角色参考图的默认表情、正向站姿、视线方向和手部姿势，也不要沿用参考图的亮面 3D/厚涂高光/圆角画框画风。',
    '手势按角色实际肢体结构调整：没有手指的角色不要硬画人类手指，用鳍手、前肢、翅膀等完成指向、抵住、托起、环抱等动作。',
    '角色细节要求：按角色设定逐项画出标志物、服装分件、印花、材质纹理和配色层次（例如皮肤高光、布料褶皱、配饰细节）；完整呈现四肢、鳍或尾的结构，不要简化成纯色块、无描边剪影或只有一个圆头和身体。',
    propLines
      ? `语义道具（逐条对应，全部必须出现在画面并与角色互动，不要额外添加无关道具）：\n${propLines}`
      : '语义道具：2–3 个与文案意象直接相关的互动道具；必须与角色发生触碰、指向、使用或展示关系，不要额外添加无关道具。',
    `场景与环境：${sceneText || '围绕文案意象设定具体环境，背景可见空间关系与主题器物'}。`,
    `场景地标：${landmarkText || '设置一个与文案相关的可画出地标物，作为画面空间参照'}。`,
    `背景陈设：${backgroundText || '背景加入 2 个可画的环境陈设或远景暗示'}。`,
    `前景遮挡：${foregroundText || '前景加入一个具体遮挡或框景元素，不得遮挡角色脸部、主道具和顶部叠字区'}。`,
    `光影与氛围：${lightingText || '明确主光源方向、冷暖对比和投影，让角色与道具产生明暗层次'}。`,
    `色彩：${paletteText || '主色与辅色贴合风格基调，点缀一处对比色'}。`,
    `画面层次：${layersText || '前景有遮挡或框景，中景角色与道具互动，背景有环境纵深'}。`,
    `叙事动作：${storyActionText || '围绕文案核心意思完成一个可见动作目标'}。`,
    `情绪节拍：${emotionBeatText || '从文案潜台词推导情绪与视线目标，不要默认开心大笑'}。`,
    `人物变化：${characterChangeText || '按角色可变项安排至少 2 处可见变化（配饰、状态、材质或姿态），不得改变物种、固定服装、固定标志物和比例'}。`,
    `角色造型：${stagingText || '按角色可变项决定临时配饰与状态，保留角色设定细节'}。`,
    companionLine,
    '画面密度：主体清晰，角色与 2–3 个语义道具发生明确互动，地标、前景、背景陈设和光影方向都可辨认；不堆满、不遮挡角色脸部与顶部叠字区。',
    '允许在角色「可变」「表演」许可范围内加入临时配饰、道具互动和状态变化，但不得改变「禁改」项。',
  ]

  return [
    `${refs} 中的角色：${character}`,
    multiRefLine(input.characterRefCount),
    styleReferenceLine(useStyleReference, styleIndex),
    '重新绘制一张横版单格插画，约 3:2 构图，插画铺满整张画面。',
    input.stylePrompt.trim() || DEFAULT_STYLE_PROMPT,
    '不要预留空白标题区，不要画标题框、色块底框、横幅或分隔线；画面顶部约 20% 保持简洁背景（墙面、天空、窗帘等低细节区域），主角脸部、关键道具和主要动作不要进入顶部 20%，方便后期在插画上直接叠加标题。',
    ...director,
    stylePriorityLine(useStyleReference),
    clean(input.feedback ?? '')
      ? `上一版角色质检问题：${clean(input.feedback ?? '')}。重画时必须补齐这些问题，同时保持角色识别锚点和画风一致。`
      : '',
    finalStyleLine(useStyleReference),
    '版式复核（最高优先级）：插画必须铺满整张单格，顶部约 20% 只画简洁背景用于后期叠标题，不得留纯空白标题带，也不得画标题框、色块底框或分隔线；任何角色、关键道具和文字都不要进入顶部叠字区。',
    '画面中不要出现任何可读文字、书页文字、标签文字、字母、数字、印章或水印。',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface CoverPromptInput {
  characterPrompt: string
  characterRefCount: number
  title: string
  expression: string
  action: string
  gesture: string
  props: string[]
  composition: string
  scene?: string
  lighting?: string
  layers?: string
  staging?: string
  emotionBeat?: string
  foreground?: string
  characterChange?: string
  companion?: string
  feedback?: string
  seriesHint?: string
  stylePrompt: string
  styleReference?: boolean
}

/** 额外封面提示词：竖版单格满版插画、标题叠图、角色主视觉与点击率表演。 */
export function buildCoverPrompt(input: CoverPromptInput): string {
  const refs = input.characterRefCount > 1 ? `参考图 1–${input.characterRefCount}` : '参考图 1'
  const styleIndex = Math.max(1, input.characterRefCount) + 1
  const character = input.characterPrompt.trim() || '参考角色参考图'
  const useStyleReference = input.styleReference !== false
  const props = input.props
    .map((item) => item.trim())
    .filter(Boolean)
    .join('、')
  const clean = (value: string) => value.trim().replace(/[。；;\s]+$/g, '')

  const coverCompanion = clean(input.companion ?? '')
  const coverCompanionLine =
    coverCompanion.length > 0
      ? isNoCompanionText(coverCompanion)
        ? `配角调度：封面不要出现额外角色、小动物或小精灵（${coverCompanion}）。`
        : `配角调度：必须出现配角——${coverCompanion}；体型约主角 1/3，必须与主角或道具互动，不能只漂浮微笑，不遮挡主体和顶部叠字区。`
      : '配角调度：按角色许可决定是否加入小配角；加入时必须服务主题并与主角或道具互动。'
  const director = [
    `封面主视觉：${input.composition.trim() || '角色居中偏下，作为画面唯一主视觉，周围错落摆放象征性道具，视觉焦点清晰'}`,
    `情绪节拍：${clean(input.emotionBeat ?? '') || '与封面主题匹配的鲜明情绪与视线目标，不要默认张嘴大笑'}。`,
    `场景与环境：${clean(input.scene ?? '') || '围绕封面主题设计具体场景，背景有环境空间与主题元素'}。`,
    `前景遮挡：${clean(input.foreground ?? '') || '前景加入一个具体道具或环境遮挡形成框景，不得遮挡角色脸部和顶部叠字区'}。`,
    `光影与氛围：${clean(input.lighting ?? '') || '明确主光源方向、冷暖对比和投影，强化点击率与画面层次'}。`,
    `画面层次：${clean(input.layers ?? '') || '前景有道具或环境遮挡，中景角色与主要道具互动，背景有场景纵深'}。`,
    `人物变化：${clean(input.characterChange ?? '') || '按角色可变项安排至少 2 处可见变化，保留固定标志物和禁改项'}。`,
    `角色造型与状态：${clean(input.staging ?? '') || '按角色可变项加入贴合主题的临时配饰或状态，保留固定标志物'}。`,
    coverCompanionLine,
    `角色表演（最高优先级，覆盖角色参考图的默认表情、视线和姿势）：表情：${clean(input.expression) || '与主题情绪一致的鲜明表情'}；动作：${clean(input.action) || '与主题相关的动作'}；手势：${clean(input.gesture) || '按角色肢体结构完成清晰指向或互动动作'}。`,
    '表情必须通过眉毛、眼睛、嘴角、视线方向和头部角度画出来；动作要画出身体朝向、前倾或后仰、重心高低和道具互动。',
    '角色参考图只用于角色长相、比例、配色和标志物；不要沿用角色参考图的默认表情、正向站姿、视线方向和手部姿势，也不要沿用参考图的亮面 3D/厚涂高光/圆角画框画风。',
    '手势按角色实际肢体结构调整：没有手指的角色不要硬画人类手指，用鳍手、前肢、翅膀等完成指向、抵住、托举、环抱等动作。',
    '角色细节要求：按角色设定逐项画出标志物、服装分件、印花、材质纹理和配色层次；完整呈现四肢、鳍或尾的结构，不要简化成纯色块、无描边剪影或只有一个圆头和身体。',
    '画面丰富度目标（中等偏高，不堆满）：主体清晰，角色与 2–3 个语义道具互动，背景有环境与光影层次，前景/背景元素不能遮挡主体或侵入顶部叠字区。',
    props ? `周围道具：${props}。` : '',
    '封面要求：一眼能看懂主题，角色表情夸张但自然、动作和手势有张力，道具与主题强相关，主体占比大，留白克制，不要堆得太满。',
  ]

  return [
    `${refs} 中的角色：${character}`,
    multiRefLine(input.characterRefCount),
    styleReferenceLine(useStyleReference, styleIndex),
    '重新绘制一张竖版单格封面插画，约 3:4 构图，插画铺满整张画面；封面大标题后期叠加在满版插画上，画面不要出现文字。',
    input.stylePrompt.trim() || DEFAULT_STYLE_PROMPT,
    input.seriesHint?.trim() ? `系列视觉规划：${input.seriesHint.trim().slice(0, 1000)}` : '',
    '不要预留空白标题区，不要画标题框、色块底框、横幅或分隔线；画面顶部约 20% 保持简洁背景（墙面、天空、虚化环境），主角脸部、关键道具和主要动作不要进入顶部 20%，方便后期在插画上直接叠加标题。',
    ...director,
    stylePriorityLine(useStyleReference),
    clean(input.feedback ?? '')
      ? `上一版质检问题：${clean(input.feedback ?? '')}。重画时必须补齐这些问题，同时保持角色识别锚点和画风一致。`
      : '',
    finalStyleLine(useStyleReference),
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
    '画法：复古博物图鉴墨线淡彩，做旧羊皮纸背景，角色全身正面居中，纯色浅背景。',
    '必须完整呈现描述里的比例、头脸、配色、服装分件、材质纹理、标志物和四肢结构；不要简化成纯色块、无描边剪影或只有一个圆头和身体。',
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
