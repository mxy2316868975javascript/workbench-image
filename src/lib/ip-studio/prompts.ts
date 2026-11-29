/**
 * 个人 IP 五段式提示词编译器。
 *
 * 来源：https://github.com/DoraRabbitYan/personal-ip-image-pack
 * 文件：references/generation-prompts.md
 * 上游仓库未声明 LICENSE；此处按用户要求逐字复制文本结构，版权归原作者。
 */
import {
  getAssetFormSpec,
  isFullFigureForm,
  isStickerForm,
  requiresCompleteLimbs,
} from './asset-forms'
import { getIpStyle, styleReferenceMode } from './styles'
import type {
  IpAssetForm,
  IpAssetRequest,
  IpCharacterSpec,
  IpIdentityLock,
  IpInputBrief,
  IpMutableField,
  IpPhoto,
  IpStyleId,
  IpVisualLock,
} from './types'

const GENERAL_BAN =
  '通用禁止：文字、签名、水印、无关标志、重复人物、裁切本资产必须完整的部位。'

const NO_PHOTO_TEXTURE =
  '不要保留真人照片的皮肤纹理、真实鼻唇结构、牙齿、单根发丝、景深或摄影光影。'

export function mutableFieldLabel(field: IpMutableField): string {
  switch (field) {
    case 'expression':
      return '表情'
    case 'pose':
      return '姿势'
    case 'gesture':
      return '手势'
    case 'required_prop':
      return '必要道具'
  }
}

function identityLockLines(lock: IpIdentityLock): string[] {
  const rows: Array<[string, string]> = [
    ['脸型', lock.faceShape],
    ['年龄感', lock.ageImpression],
    ['发型/发色', lock.hair],
    ['眼睛/眼镜', lock.eyesAndGlasses],
    ['肤色/腮红', lock.skinAndBlush],
    ['标志性穿搭', lock.outfit],
    ['配饰', lock.accessories.join('、')],
    ['比例', lock.proportions],
  ]
  return rows.filter(([, value]) => value.trim()).map(([label, value]) => `- ${label}：${value.trim()}`)
}

function visualLockLines(lock: IpVisualLock): string[] {
  const styleName = lock.styleId === 'legacy' ? '旧版设定' : getIpStyle(lock.styleId).displayName
  const rows: Array<[string, string]> = [
    ['风格', `${lock.styleId} ${styleName}`],
    ['风格变体', lock.styleVariant],
    ['配色', lock.palette.join('、')],
    ['线条/材质', lock.lineMaterial],
    ['背景', lock.background],
  ]
  return rows.filter(([, value]) => value.trim()).map(([label, value]) => `- ${label}：${value.trim()}`)
}

/** 输入图职责：ID-01 主身份，ID-02 只校正指定特征；风格图固定不附带。 */
export function buildInputRoleBlock(options: {
  mode: 'prototype' | 'asset'
  styleId: IpStyleId
  photos?: IpPhoto[]
}): string {
  const lines: string[] = ['[输入图职责]']
  if (options.mode === 'prototype') {
    lines.push('身份参考：')
    lines.push('- ID-01（primary_identity）：只定义脸型、发型、发色、分缝、眼镜、标志性穿搭。')
    const optional = options.photos?.find((photo) => photo.role === 'optional_feature_check')
    if (optional) {
      lines.push(
        `- ID-02（optional_feature_check）：仅校正 ${optional.notes.trim() || '用户指定的具体特征'}；与 ID-01 冲突时以 ID-01 和已确认角色卡为准。`,
      )
    }
  } else {
    lines.push('身份参考：')
    lines.push(
      '- ID-01（approved_anchor）：已确认原型；只继承脸型、发型、发色、分缝、眼镜、标志性穿搭、比例和配色。',
    )
    lines.push('- 不使用原始真人照片重新设计角色。')
  }
  lines.push('风格参考：')
  lines.push(
    styleReferenceMode(options.styleId) === 'text_spec_only'
      ? `- 不附带任何内置风格图；reference_mode 为 text_spec_only，只使用 ${options.styleId} 的文字规则。`
      : `- 可使用 ${options.styleId} 已清权的风格参考图，只提取视觉语言。`,
  )
  lines.push('身份图不得传递皮肤纹理、真实鼻唇结构、牙齿、单根发丝、景深或摄影光影。')
  lines.push('风格图不得传递参考人物的身份、发色、服装、宠物、道具、文字、签名或水印。')
  return lines.join('\n')
}

/** 不可变的人物锁。 */
export function buildIdentityLockBlock(spec: IpCharacterSpec): string {
  const lines: string[] = ['[不可变的人物锁]']
  const label =
    spec.kind === 'frozen'
      ? `严格保持已确认角色 [character-spec-${spec.versionLabel}] 的：`
      : `严格保持当前角色草案 [character-spec-${spec.versionLabel}] 的：`
  lines.push(label)
  lines.push('identity_lock：')
  const identityLines = identityLockLines(spec.identityLock)
  lines.push(...(identityLines.length > 0 ? identityLines : ['- （未填写，仅按输入照片的可见特征）']))
  lines.push('visual_lock：')
  const visualLines = visualLockLines(spec.visualLock)
  lines.push(...(visualLines.length > 0 ? visualLines : ['- （未填写）']))
  if (spec.doNotChange.length > 0) {
    lines.push(`do_not_change：${spec.doNotChange.join('、')}。`)
  }
  lines.push(NO_PHOTO_TEXTURE)
  return lines.join('\n')
}

/** 风格渲染：逐条注入 render_rules。 */
export function buildStyleRenderBlock(styleId: IpStyleId): string {
  const style = getIpStyle(styleId)
  const lines: string[] = ['[风格渲染]']
  lines.push(`按 ${style.id}（${style.displayName}）的 render_rules 绘制：`)
  for (const rule of style.renderRules) lines.push(`- ${rule}`)
  lines.push('不要复制任何参考人物的身份、服装、道具、文字、签名或水印。')
  return lines.join('\n')
}

function framingText(form: IpAssetForm): string {
  const spec = getAssetFormSpec(form)
  switch (spec.framing) {
    case 'head_or_shoulders':
      return '头部与肩部完整，人物位于画面中央。'
    case 'bust_with_safe_padding':
      return `半身构图，四周保留 ${spec.safePadding ?? '12%'} 安全边距。`
    case 'full_figure_with_safe_margin':
      return `完整人物，四周保留安全边距${spec.safePadding ? `（约 ${spec.safePadding}）` : ''}。`
    case 'character_plus_one_meaningful_scene_element':
      return '人物 + 一个与主题有关的微型场景元素，不是复杂插画。'
    case 'portrait_or_bust_with_copy_safe_area':
      return '头像或半身构图，预留文案安全区。'
    default:
      return spec.framing
  }
}

/** 资产与本轮唯一变量。 */
export function buildAssetBlock(options: {
  form: IpAssetForm
  background: string
  variation: string
  mutableField: IpMutableField
  requiredProp?: string
  prototype?: boolean
  lowerGarmentConfirmed?: boolean
  styleId: IpStyleId
}): string {
  const spec = getAssetFormSpec(options.form)
  const lines: string[] = ['[资产与本轮唯一变量]']
  const size = spec.targetPixelSize ? `${spec.targetPixelSize[0]}x${spec.targetPixelSize[1]}` : '按工具实际输出'
  lines.push(
    `生成一个 ${options.form}，画幅 ${spec.aspectRatio ?? '按工具实际输出'}，目标输出 ${size}，背景 ${options.background || '按风格默认'}。`,
  )
  lines.push(`人物数量为 1；${framingText(options.form)}`)
  if (options.prototype) {
    lines.push('这是角色原型，只生成单人、干净构图、无无关道具；角色轮廓缩小后仍要清楚可辨。')
    lines.push('原型阶段不生成表情包、动作包或换装包。')
  } else {
    const variable = options.requiredProp
      ? `${mutableFieldLabel(options.mutableField)}：${options.variation}；必要道具：${options.requiredProp}`
      : `${mutableFieldLabel(options.mutableField)}：${options.variation}`
    lines.push(`本轮唯一可变项：${variable}。`)
  }
  if (isStickerForm(options.form)) {
    lines.push('需要真实透明背景；不要用白色、棋盘格或纯色块模拟透明。')
  }
  if (isFullFigureForm(options.form)) {
    if (options.prototype) {
      lines.push(
        '这是角色原型：根据 ID-01/ID-02 的身份照片建立完整全身，完整展示服装、袜子、鞋子和配饰；不要使用 approved_anchor 重新设计人物。',
      )
      lines.push(
        '严格保持 identity_lock 中的比例；如果未定义比例，使用所选风格 render_rules 的比例范围，不以样例人物体型为准。',
      )
      lines.push('人物从头顶到鞋底完整出现，四周保留安全边距。')
    } else {
      lines.push(
        `输入图是已确认的 approved_anchor。把同一个人物延展为完整全身 ${options.form}，不要重新设计脸、发型、上衣、眼镜、配饰、配色或绘画材质。`,
      )
      lines.push(
        '严格保持当前 character-spec 的 proportions；如果未定义比例，使用所选风格 render_rules 的比例范围，不以样例人物体型为准。',
      )
      lines.push(
        '人物从头顶到鞋底完整出现，四周保留安全边距。下装、袜子和动作按以下优先级决定：本轮用户明确要求 → 已确认角色卡 → 输入照片的明确特征 → 与账号定位和已确认上衣协调的中性补全。',
      )
      if (options.lowerGarmentConfirmed) {
        lines.push('本轮已确认：下装、袜子和鞋子按角色卡中性补全。')
      }
    }
  }
  if (options.form === 'outfit_variant') {
    lines.push('只改变本轮确认的服装；脸、发型、眼镜、比例和配色保持 vN 不变。')
  }
  if (options.form === 'scene_card') {
    lines.push('每张 scene_card 只安排一个与主题有关的微型场景元素，保留大面积留白。')
  }
  return lines.join('\n')
}

/** 禁止项：通用禁止 + 风格 negative_rules。 */
export function buildNegativeBlock(styleId: IpStyleId, form: IpAssetForm): string {
  const style = getIpStyle(styleId)
  const parts = requiresCompleteLimbs(form) ? '头顶、四肢、鞋子和必要配饰' : '头部、肩部和必要配饰'
  const lines: string[] = ['[禁止项]']
  lines.push(GENERAL_BAN.replace('本资产必须完整的部位', parts))
  if (isStickerForm(form)) {
    lines.push('不要用白色或棋盘格伪装透明背景。')
  }
  if (form === 'scene_card') {
    lines.push('不要堆叠无关道具，不要复杂电影场景。')
  }
  lines.push(`风格禁止：${style.negativeRules.join('、')}。`)
  return lines.join('\n')
}

export function buildPrototypePrompt(options: {
  spec: IpCharacterSpec
  styleId: IpStyleId
  brief: IpInputBrief
  photos: IpPhoto[]
  form: IpAssetForm
  background: string
}): string {
  const { spec, styleId, brief, photos, form, background } = options
  const style = getIpStyle(styleId)
  const sections = [
    buildInputRoleBlock({ mode: 'prototype', styleId, photos }),
    buildIdentityLockBlock(spec),
    buildStyleRenderBlock(styleId),
    buildAssetBlock({
      form,
      background: background || style.defaults.background,
      variation: brief.creative.tone || 'neutral',
      mutableField: 'expression',
      prototype: true,
      styleId,
    }),
    buildNegativeBlock(styleId, form),
  ]
  return sections.join('\n\n')
}

export function buildAssetPrompt(options: {
  spec: IpCharacterSpec
  styleId: IpStyleId
  request: IpAssetRequest
  background: string
}): string {
  const { spec, styleId, request, background } = options
  const style = getIpStyle(styleId)
  const sections = [
    buildInputRoleBlock({ mode: 'asset', styleId }),
    buildIdentityLockBlock(spec),
    buildStyleRenderBlock(styleId),
    buildAssetBlock({
      form: request.assetForm,
      background: background || style.defaults.background,
      variation: request.variation,
      mutableField: request.mutableField,
      requiredProp: request.requiredProp,
      lowerGarmentConfirmed: request.lowerGarmentConfirmed,
      styleId,
    }),
    buildNegativeBlock(styleId, request.assetForm),
  ]
  return sections.join('\n\n')
}

/** 写入 generation_baseline.negative_prompt，便于契约导出。 */
export function buildNegativePrompt(styleId: IpStyleId): string {
  return getIpStyle(styleId).negativeRules.join('、')
}

export function buildPromptForRequest(options: {
  spec: IpCharacterSpec
  styleId: IpStyleId
  brief: IpInputBrief
  photos: IpPhoto[]
  request: IpAssetRequest
  background: string
  prototype?: boolean
}): string {
  if (options.prototype) {
    return buildPrototypePrompt({
      spec: options.spec,
      styleId: options.styleId,
      brief: options.brief,
      photos: options.photos,
      form: options.request.assetForm,
      background: options.background,
    })
  }
  return buildAssetPrompt({
    spec: options.spec,
    styleId: options.styleId,
    request: options.request,
    background: options.background,
  })
}
