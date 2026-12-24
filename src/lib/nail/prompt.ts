/** 美甲生图提示词：参考图可全部省略，按角色动态拼接衣服款式与槽位约束。 */

import { nailLengthLabel, nailShapeLabel, nailSizeSystemLabel } from './presets.ts'
import type { NailDraft, NailLanguage, NailReferenceRole, NailSlot } from './types.ts'

function specLines(draft: NailDraft): string[] {
  const spec = draft.spec
  const lines = [
    `甲型：${nailShapeLabel(spec.shape)}（${spec.shape || '按款式描述'}）`,
    `长度：${nailLengthLabel(spec.length)}（${spec.length || '按款式描述'}）`,
    `尺码：${nailSizeSystemLabel(spec.sizeSystem)}${spec.sizes.trim() ? `，${spec.sizes.trim()}` : ''}`,
  ]
  if (spec.palette.trim()) lines.push(`配色：${spec.palette.trim()}`)
  if (spec.style.trim()) lines.push(`风格：${spec.style.trim()}`)
  if (spec.decorations.trim()) lines.push(`装饰：${spec.decorations.trim()}`)
  if (spec.notes.trim()) lines.push(`备注：${spec.notes.trim()}`)
  if (draft.designPrompt.trim()) lines.push(`款式描述：${draft.designPrompt.trim()}`)
  return lines
}

/** 根据模式、槽位和实际可用图片决定参考图顺序；空数组表示纯文生图。 */
export function nailReferenceRoles(input: {
  draft: NailDraft
  slot: NailSlot
  hasDesign?: boolean
  hasHand?: boolean
}): NailReferenceRole[] {
  if (
    input.slot === 'size-guide' ||
    input.slot === 'apply-guide' ||
    input.slot === 'brand-card' ||
    input.slot === 'spec-card'
  ) {
    return []
  }
  const hasDesign = Boolean(input.hasDesign)
  const hasHand = Boolean(input.hasHand)
  if (input.draft.mode === 'preview') {
    const roles: NailReferenceRole[] = []
    if (hasHand) roles.push('hand')
    if (hasDesign) roles.push('design')
    return roles
  }
  if (hasDesign) {
    if (input.slot === 'hand' && hasHand) return ['design', 'hand']
    return ['design']
  }
  if (input.slot === 'hand' && hasHand) return ['hand']
  return []
}

function referenceDescription(roles: NailReferenceRole[], preview: boolean): string {
  const designIndex = roles.indexOf('design') + 1
  const handIndex = roles.indexOf('hand') + 1
  const hasDesign = designIndex > 0
  const hasHand = handIndex > 0
  if (preview) {
    if (hasHand && hasDesign) {
      return `【参考图说明】参考图 ${handIndex} = 需要编辑的手部照片；参考图 ${designIndex} = 穿戴甲设计图，是唯一设计来源。`
    }
    if (hasHand) {
      return `【参考图说明】参考图 ${handIndex} = 需要编辑的手部照片；本次没有设计参考图，请按【款式规格】在指甲区域生成穿戴甲。`
    }
    if (hasDesign) {
      return `【参考图说明】参考图 ${designIndex} = 穿戴甲设计图，是唯一设计来源；本次没有手部照片，请生成一只自然的手佩戴该设计。`
    }
    return '【参考图说明】本次没有参考图；请严格按【款式规格】生成自然的手部佩戴穿戴甲效果。'
  }
  if (hasDesign && hasHand) {
    return `【参考图说明】参考图 ${designIndex} = 穿戴甲设计图，是唯一设计来源；参考图 ${handIndex} = 手部/手模参考，只参考手型、肤色、姿势和光线，不要复制参考图 ${handIndex} 的指甲款式。`
  }
  if (hasDesign) return `【参考图说明】参考图 ${designIndex} = 穿戴甲设计图，是唯一设计来源。`
  if (hasHand) {
    return `【参考图说明】参考图 ${handIndex} = 手部/手模参考，只参考手型、肤色、姿势和光线；指甲款式按【款式规格】生成，不要复制参考图原有指甲。`
  }
  return '【参考图说明】本次没有参考图；请严格按【款式规格】和槽位要求生成，不要添加规格外的品牌、文字或道具。'
}

function commonConstraints(language: NailLanguage, roles: NailReferenceRole[]): string {
  const designIndex = roles.indexOf('design') + 1
  const hasDesign = designIndex > 0
  const textRule =
    language === 'zh'
      ? '画面内不要出现任何文字、字母、数字、水印、签名、品牌 logo、价格标签、平台 UI 或边框。'
      : 'No text, letters, numbers, watermark, signature, brand logo, price tag, platform UI, or borders anywhere in the image.'
  return [
    '硬性约束：',
    hasDesign
      ? `1. 参考图 ${designIndex} 的穿戴甲设计是唯一设计来源，严格保持甲片颜色、图案、渐变、钻饰、金属件、手绘细节、光泽和整体风格，不重新设计、不改色、不增删装饰。`
      : '1. 严格按【款式规格】生成甲片颜色、图案、渐变、钻饰、金属件、手绘细节、光泽和整体风格，不加入规格外的元素。',
    `2. 甲型、长度和尺码以用户规格为准；若规格不明确，按${hasDesign ? '参考图设计' : '款式描述'}保持。`,
    '3. 手部必须自然真实：一只手最多 5 根手指，5 个指甲数量正确，关节、皮肤、指甲边缘自然；禁止多余手指、断指、融合手指、错位指甲或重复甲片。',
    '4. 画面干净、真实摄影质感，柔和自然光，主体清晰；不要塑料玩具感、不要卡通、不要 3D 渲染、不要插画。',
    '5. 不要把参考图里的背景、包装、手、工具或道具原样复制进新画面，除非槽位明确要求。',
    `6. ${textRule}`,
  ].join('\n')
}

function listingSlotPrompt(slot: NailSlot, roles: NailReferenceRole[]): string {
  const designIndex = roles.indexOf('design') + 1
  const handIndex = roles.indexOf('hand') + 1
  const hasDesign = designIndex > 0
  const hasHand = handIndex > 0
  const designPhrase = hasDesign ? `参考图 ${designIndex} 的穿戴甲设计` : '【款式规格】描述的穿戴甲'
  switch (slot) {
    case 'hero':
      return `【本张槽位：白底产品主图】纯白无缝背景，柔光棚拍，10 片穿戴甲整齐排列（扇形或两排），展示${designPhrase}，产品占画面主体，边缘、纹理和钻饰细节清晰；不出现手、人物、包装、道具或文字。`
    case 'hand': {
      const lines = [
        '【本张槽位：手模佩戴图】',
        `画面中只出现一只自然的手，手指舒展、手背或侧手朝向镜头，完整展示 5 个指甲佩戴${designPhrase}的效果。`,
      ]
      if (hasDesign && hasHand) {
        lines.push(
          `手型、肤色、姿势和光线尽量参考参考图 ${handIndex}，但指甲必须是参考图 ${designIndex} 的款式，不是参考图 ${handIndex} 的指甲。`,
        )
      } else if (hasHand) {
        lines.push(`手型、肤色、姿势和光线参考参考图 ${handIndex}，但指甲按【款式规格】生成，不复制参考图原有指甲。`)
      } else {
        lines.push('使用自然、干净、真实的女性或中性手模手部，不要夸张美甲或额外饰品。')
      }
      lines.push('浅中性色干净背景，柔光，手部占画面主体，指甲清晰可辨；不要出现人脸、衣袖、其他手、工具或文字。')
      return lines.join('\n')
    }
    case 'lifestyle':
      return `【本张槽位：生活场景图】手部自然佩戴${designPhrase}，在干净明亮的日常场景中拿咖啡杯、放在桌面、翻书或轻搭在包上；浅景深，背景柔和虚化，穿戴甲保持清晰、颜色准确，不出现人脸和文字。`
    case 'detail':
      return `【本张槽位：细节特写图】微距特写 1-2 片穿戴甲产品，展示${designPhrase}的材质、渐变、猫眼、手绘线条、钻饰和金属装饰细节；干净中性背景，柔光，浅景深，不出现手、人物和文字。`
    default:
      return ''
  }
}

function previewPrompt(slot: NailSlot, roles: NailReferenceRole[]): string {
  const designIndex = roles.indexOf('design') + 1
  const handIndex = roles.indexOf('hand') + 1
  const hasDesign = designIndex > 0
  const hasHand = handIndex > 0
  const lines: string[] = []
  if (hasHand && hasDesign) {
    lines.push(
      '【编辑要求】',
      `1. 只修改参考图 ${handIndex} 中指甲区域：把参考图 ${designIndex} 的穿戴甲款式准确应用到所有可见指甲上，保持甲片颜色、图案、装饰、光泽、甲型和长度。`,
      `2. 保持参考图 ${handIndex} 的手部姿势、手指数量与形状、肤色、手腕、背景、光线、饰品、袖口和构图不变；不要把参考图 ${designIndex} 的手、背景或道具带进画面。`,
      '3. 指甲与手指连接自然，甲片透视、比例和边缘真实；不要出现多余手指、断指、融合手指、重复甲片或漂浮甲片。',
      '4. 真实照片质感，保留参考图 1 的清晰度和光线；不要塑料感、不要卡通、不要 3D 渲染。',
    )
  } else if (hasHand) {
    lines.push(
      '【编辑要求】',
      `1. 只修改参考图 ${handIndex} 中指甲区域：按【款式规格】生成一套统一的穿戴甲并应用到所有可见指甲上。`,
      `2. 保持参考图 ${handIndex} 的手部姿势、手指数量与形状、肤色、手腕、背景、光线、饰品、袖口和构图不变；不要保留参考图原有指甲款式。`,
      '3. 指甲与手指连接自然，甲片透视、比例和边缘真实；不要出现多余手指、断指、融合手指、重复甲片或漂浮甲片。',
      '4. 真实照片质感，保留参考图的清晰度和光线；不要塑料感、不要卡通、不要 3D 渲染。',
    )
  } else if (hasDesign) {
    lines.push(
      '【生成要求】',
      `1. 参考图 ${designIndex} 是穿戴甲设计图，请生成一只自然的手佩戴该设计；5 个指甲清晰可见，甲片颜色、图案、装饰、甲型和长度与参考图一致。`,
      '2. 使用自然、干净、真实的女性或中性手模手部，手部结构自然；不要出现人脸、衣袖、工具或包装。',
      '3. 浅中性色干净背景，柔光，手部占画面主体，指甲清晰可辨；不要塑料感、不要卡通、不要 3D 渲染。',
    )
  } else {
    lines.push(
      '【生成要求】',
      '1. 本次没有参考图，请严格按【款式规格】生成一套统一的穿戴甲，并让一只自然的手佩戴；5 个指甲清晰可见。',
      '2. 使用自然、干净、真实的女性或中性手模手部，手部结构自然；不要出现人脸、衣袖、工具或包装。',
      '3. 浅中性色干净背景，柔光，手部占画面主体，指甲清晰可辨；不要塑料感、不要卡通、不要 3D 渲染。',
    )
  }
  if (slot === 'preview-close') {
    lines.push(
      '【本张槽位：局部特写预览】取景更贴近指甲，重点展示 2-3 个指甲的款式和细节，但仍保持自然手部结构、姿势和背景。',
    )
  } else {
    lines.push('【本张槽位：整手佩戴预览】完整展示整只手和 5 个指甲的佩戴效果。')
  }
  return lines.join('\n')
}

/** 生成单个槽位的完整提示词；合成卡槽位返回空字符串。 */
export function buildNailPrompt(input: {
  draft: NailDraft
  slot: NailSlot
  referenceRoles?: NailReferenceRole[]
}): string {
  const { draft, slot } = input
  const roles =
    input.referenceRoles ??
    nailReferenceRoles({
      draft,
      slot,
      hasDesign: draft.designImageIds.length > 0,
      hasHand: Boolean(draft.handImageId),
    })
  if (slot === 'size-guide' || slot === 'apply-guide' || slot === 'brand-card' || slot === 'spec-card') {
    return ''
  }
  if (draft.mode === 'preview') {
    return [
      referenceDescription(roles, true),
      '',
      '【款式规格】',
      ...specLines(draft),
      '',
      previewPrompt(slot, roles),
      '',
      commonConstraints(draft.language, roles),
    ].join('\n')
  }
  const slotPrompt = listingSlotPrompt(slot, roles)
  if (!slotPrompt) return ''
  return [
    '你是一名专业穿戴甲（press-on nails）商品摄影师和电商视觉设计师。请生成一张用于商品上架的图片。',
    referenceDescription(roles, false),
    '',
    '【款式规格】',
    ...specLines(draft),
    '',
    slotPrompt,
    '',
    commonConstraints(draft.language, roles),
  ].join('\n')
}
