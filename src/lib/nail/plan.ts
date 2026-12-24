/** 美甲计划：根据模式、平台、手部尺寸生成槽位计划，并与已有状态合并。 */

import { DEFAULT_NAIL_SPEC, NAIL_SLOT_META, nailPlatformPreset, nailSlotsForMode } from './presets.ts'
import { buildNailPrompt, nailReferenceRoles } from './prompt.ts'
import type { NailDraft, NailMode, NailPlan, NailSourceSize } from './types.ts'

export interface NailRequestSize {
  width: number
  height: number
  requestSize: string
}

function round16(value: number): number {
  return Math.max(256, Math.round(value / 16) * 16)
}

/** preview 模式按手部源图比例计算请求/输出尺寸，长边不超过 1536。 */
export function previewNailSize(handSize?: NailSourceSize): NailRequestSize {
  if (!handSize || handSize.width <= 0 || handSize.height <= 0) {
    return { width: 1080, height: 1350, requestSize: '1152x1536' }
  }
  const scale = Math.min(1, 1536 / Math.max(handSize.width, handSize.height))
  const width = round16(handSize.width * scale)
  const height = round16(handSize.height * scale)
  return { width, height, requestSize: `${width}x${height}` }
}

export function buildNailPlans(draft: NailDraft): NailPlan[] {
  const platform = nailPlatformPreset(draft.platform)
  const handSize = draft.handImageId ? draft.sourceSizes[draft.handImageId] : undefined
  const previewSize = previewNailSize(handSize)
  const hasDesign = draft.designImageIds.length > 0
  const hasHand = Boolean(draft.handImageId)
  return nailSlotsForMode(draft.mode, draft.includeBrandCard).map((slot, index) => {
    const meta = NAIL_SLOT_META[slot]
    const isPreviewAi = draft.mode === 'preview' && meta.kind === 'ai'
    const width =
      meta.kind === 'ai' && !isPreviewAi
        ? platform.outputWidth
        : meta.kind === 'ai'
          ? previewSize.width
          : meta.defaultWidth
    const height =
      meta.kind === 'ai' && !isPreviewAi
        ? platform.outputHeight
        : meta.kind === 'ai'
          ? previewSize.height
          : meta.defaultHeight
    const requestSize =
      meta.kind === 'ai' ? (isPreviewAi ? previewSize.requestSize : platform.requestSize) : `${width}x${height}`
    return {
      index,
      slot,
      kind: meta.kind,
      title: meta.title,
      prompt:
        meta.kind === 'ai'
          ? buildNailPrompt({
              draft,
              slot,
              referenceRoles: nailReferenceRoles({ draft, slot, hasDesign, hasHand }),
            })
          : '',
      width,
      height,
      requestSize,
      selected: true,
      status: 'pending',
      error: null,
    }
  })
}

/** 保留同槽位已有的选中、状态和错误，只更新标题、提示词和尺寸。 */
export function mergeNailPlans(previous: NailPlan[], next: NailPlan[]): NailPlan[] {
  const bySlot = new Map(previous.map((plan) => [plan.slot, plan]))
  return next.map((plan) => {
    const old = bySlot.get(plan.slot)
    if (!old) return plan
    return {
      ...plan,
      selected: old.selected,
      status: old.status,
      error: old.error ?? null,
    }
  })
}

export function syncNailPlans(draft: NailDraft): NailDraft {
  return {
    ...draft,
    plans: mergeNailPlans(draft.plans, buildNailPlans(draft)),
  }
}

export function createNailDraft(mode: NailMode = 'listing'): NailDraft {
  const now = new Date().toISOString()
  const base: NailDraft = {
    id: crypto.randomUUID(),
    mode,
    name: '',
    brand: '',
    sku: '',
    platform: 'tiktok',
    language: 'en',
    spec: { ...DEFAULT_NAIL_SPEC },
    designPrompt: '',
    copy: { title: '', description: '', tags: [] },
    designImageIds: [],
    handImageId: null,
    sourceSizes: {},
    includeBrandCard: false,
    plans: [],
    createdAt: now,
    updatedAt: now,
  }
  return {
    ...base,
    plans: buildNailPlans(base),
  }
}
