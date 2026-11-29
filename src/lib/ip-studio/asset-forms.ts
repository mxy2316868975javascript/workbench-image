/**
 * 资产形态规范。
 *
 * 来源：https://github.com/DoraRabbitYan/personal-ip-image-pack
 * 文件：references/asset-forms.yaml
 * 上游仓库未声明 LICENSE；此处按用户要求逐字复制文本规则，版权归原作者。
 */
import type { IpAssetForm, IpAssetFormOrPreview, IpAssetFormSpec } from './types'

export const IP_ASSET_FORM_SPECS: Record<IpAssetFormOrPreview, IpAssetFormSpec> = {
  avatar: {
    id: 'avatar',
    targetPixelSize: [1024, 1024],
    aspectRatio: '1:1',
    format: 'png',
    alpha: 'preferred',
    subjectCount: 1,
    framing: 'head_or_shoulders',
    textAllowed: false,
  },
  bust_sticker: {
    id: 'bust_sticker',
    targetPixelSize: [1024, 1024],
    aspectRatio: '1:1',
    format: 'png',
    alpha: 'required',
    subjectCount: 1,
    framing: 'bust_with_safe_padding',
    safePadding: '12%',
    textAllowed: false,
  },
  full_body: {
    id: 'full_body',
    targetPixelSize: [1080, 1350],
    aspectRatio: '4:5',
    format: 'png',
    alpha: 'preferred',
    subjectCount: 1,
    framing: 'full_figure_with_safe_margin',
    textAllowed: false,
  },
  full_body_sticker: {
    id: 'full_body_sticker',
    targetPixelSize: [1080, 1350],
    aspectRatio: '4:5',
    format: 'png',
    alpha: 'required',
    subjectCount: 1,
    framing: 'full_figure_with_safe_margin',
    safePadding: '10%',
    textAllowed: false,
  },
  outfit_variant: {
    id: 'outfit_variant',
    targetPixelSize: [1080, 1350],
    aspectRatio: '4:5',
    format: 'png',
    alpha: 'preferred',
    subjectCount: 1,
    framing: 'full_figure_with_safe_margin',
    textAllowed: false,
  },
  scene_card: {
    id: 'scene_card',
    targetPixelSize: [1080, 1350],
    aspectRatio: '4:5',
    format: 'png',
    alpha: 'not_required',
    subjectCount: 1,
    framing: 'character_plus_one_meaningful_scene_element',
    textAllowed: false,
  },
  cover_card: {
    id: 'cover_card',
    targetPixelSize: [1080, 1440],
    aspectRatio: '3:4',
    format: 'png',
    alpha: 'not_required',
    subjectCount: 1,
    framing: 'portrait_or_bust_with_copy_safe_area',
    textAllowed: false,
  },
  preview_sheet: {
    id: 'preview_sheet',
    format: 'png',
    alpha: 'not_required',
    framing: 'review_only',
    textAllowed: false,
    role: 'review_only',
    sourceOfTruth: false,
    generatedFrom: 'qa_passed_source_assets_only',
  },
}

export const IP_ASSET_FORM_LABELS: Record<IpAssetFormOrPreview, string> = {
  avatar: '头像',
  bust_sticker: '半身贴纸',
  full_body: '全身立绘',
  full_body_sticker: '全身贴纸',
  outfit_variant: '换装',
  scene_card: '场景卡',
  cover_card: '封面卡',
  preview_sheet: '预览拼图',
}

export const IP_ASSET_FORM_HINTS: Record<IpAssetFormOrPreview, string> = {
  avatar: '头部或肩部，适合头像与个人主页。',
  bust_sticker: '半身 + 12% 安全边距，要求真实透明背景。',
  full_body: '完整人物，适合立绘与动作素材。',
  full_body_sticker: '完整人物 + 10% 安全边距，要求真实透明背景。',
  outfit_variant: '完整人物换装，必须保持脸、发型和比例不变。',
  scene_card: '人物 + 一个必要场景元素，不是复杂插画。',
  cover_card: '头像或半身 + 文案安全区，适合封面。',
  preview_sheet: '只用于查看的拼图，不能替代源资产。',
}

export const IP_ALPHA_LABELS: Record<IpAssetFormSpec['alpha'], string> = {
  preferred: '尽量透明',
  required: '必须透明',
  not_required: '无需透明',
}

export function getAssetFormSpec(form: IpAssetFormOrPreview): IpAssetFormSpec {
  return IP_ASSET_FORM_SPECS[form]
}

export function assetTargetSize(form: IpAssetForm): [number, number] | undefined {
  return getAssetFormSpec(form).targetPixelSize
}

export function assetAspectRatio(form: IpAssetForm): string | undefined {
  return getAssetFormSpec(form).aspectRatio
}

export function assetRequiresAlpha(form: IpAssetForm): boolean {
  return getAssetFormSpec(form).alpha === 'required'
}

export function assetPrefersAlpha(form: IpAssetForm): boolean {
  return getAssetFormSpec(form).alpha !== 'not_required'
}

export function isFullFigureForm(form: IpAssetForm): boolean {
  return form === 'full_body' || form === 'full_body_sticker' || form === 'outfit_variant'
}

export function isStickerForm(form: IpAssetForm): boolean {
  return form === 'bust_sticker' || form === 'full_body_sticker'
}

/** 需要完整肢体与鞋子的资产形态。 */
export function requiresCompleteLimbs(form: IpAssetForm): boolean {
  return isFullFigureForm(form)
}

/** 生图参数里的背景值：透明/纯色。 */
export function requestedBackgroundForForm(form: IpAssetForm, preferred?: string): string {
  if (preferred?.trim()) return preferred.trim()
  return assetRequiresAlpha(form) ? 'transparent' : 'solid'
}

/** 把契约里的背景描述映射为端点支持的 transparent / opaque。 */
export function resolveGenBackground(form: IpAssetForm, requested?: string): 'transparent' | 'opaque' {
  const value = (requested ?? '').trim().toLowerCase()
  if (!value) return assetPrefersAlpha(form) ? 'transparent' : 'opaque'
  if (value === 'transparent' || value === 'solid' || value === 'opaque') {
    return value === 'transparent' ? 'transparent' : 'opaque'
  }
  if (value === 'white_or_transparent' || value.startsWith('transparent')) return 'transparent'
  if (value.includes('transparent_for_sticker')) {
    return isStickerForm(form) ? 'transparent' : 'opaque'
  }
  return 'opaque'
}
