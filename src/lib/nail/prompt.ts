/** 美甲生图提示词：全英文模板，按设计概念逐指锁定款式，参考图可全部省略。 */

import type { NailConcept } from './concept.ts'
import { nailLengthEnLabel, nailShapeEnLabel, nailSizeSystemEnLabel } from './presets.ts'
import type { NailDraft, NailReferenceRole, NailSlot } from './types.ts'

function conceptSpecLines(concept: NailConcept): string[] {
  return [
    `[Design Concept] ${concept.name}`,
    `Palette: ${concept.palette}`,
    `Style: ${concept.style}`,
    `Decorations: ${concept.decorations}`,
    `Notes: ${concept.notes}`,
    `Design brief: ${concept.designPrompt}`,
    'Per-finger design (follow exactly for all five fingers; do not add, remove, or recolor any element):',
    ...concept.fingers.map((finger) => `- ${finger.finger}: ${finger.detail}`),
    'Keep the exact same design across every image; do not redesign.',
  ]
}

function specLines(draft: NailDraft): string[] {
  const spec = draft.spec
  const lines = [
    `Shape: ${nailShapeEnLabel(spec.shape)} (${spec.shape || 'follow design description'})`,
    `Length: ${nailLengthEnLabel(spec.length)} (${spec.length || 'follow design description'})`,
    `Size system: ${nailSizeSystemEnLabel(spec.sizeSystem)}${spec.sizes.trim() ? `, ${spec.sizes.trim()}` : ''}`,
  ]
  if (draft.concept) {
    lines.push(...conceptSpecLines(draft.concept))
    return lines
  }
  if (spec.palette.trim()) lines.push(`Palette: ${spec.palette.trim()}`)
  if (spec.style.trim()) lines.push(`Style: ${spec.style.trim()}`)
  if (spec.decorations.trim()) lines.push(`Decorations: ${spec.decorations.trim()}`)
  if (spec.notes.trim()) lines.push(`Notes: ${spec.notes.trim()}`)
  if (draft.designPrompt.trim()) lines.push(`Design brief: ${draft.designPrompt.trim()}`)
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
    input.slot === 'whats-included' ||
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
      return `[Reference Images] Reference image ${handIndex} = hand photo to edit; reference image ${designIndex} = press-on nail design, the only design source.`
    }
    if (hasHand) {
      return `[Reference Images] Reference image ${handIndex} = hand photo to edit; no design reference image for this request, follow [Design Spec] for the nail area.`
    }
    if (hasDesign) {
      return `[Reference Images] Reference image ${designIndex} = press-on nail design, the only design source; no hand photo for this request, generate a natural hand wearing the design.`
    }
    return '[Reference Images] No reference images for this request; follow [Design Spec] strictly to generate natural hands wearing the press-on nails.'
  }
  if (hasDesign && hasHand) {
    return `[Reference Images] Reference image ${designIndex} = press-on nail design, the only design source; reference image ${handIndex} = hand/model reference, use only hand shape, skin tone, pose and lighting, do not copy its nail design.`
  }
  if (hasDesign)
    return `[Reference Images] Reference image ${designIndex} = press-on nail design, the only design source.`
  if (hasHand) {
    return `[Reference Images] Reference image ${handIndex} = hand/model reference, use only hand shape, skin tone, pose and lighting; follow [Design Spec] for the nails and do not copy the original nails in the reference.`
  }
  return '[Reference Images] No reference images for this request; follow [Design Spec] and the slot requirements strictly, and do not add brands, text, or props beyond the spec.'
}

function commonConstraints(roles: NailReferenceRole[]): string {
  const designIndex = roles.indexOf('design') + 1
  const hasDesign = designIndex > 0
  return [
    'Hard constraints:',
    hasDesign
      ? `1. Reference image ${designIndex} is the only design source. Keep the exact nail colors, patterns, gradients, rhinestones, metal hardware, hand-painted details, finish and overall style; do not redesign, recolor, add or remove decorations.`
      : '1. Follow [Design Spec] strictly for nail colors, patterns, gradients, rhinestones, metal hardware, hand-painted details, finish and overall style; do not add elements outside the spec.',
    '2. Nail shape, length and sizing follow the user spec; if the spec is unclear, keep the reference design or design description.',
    '3. Hands must look realistic: one hand has at most five fingers and exactly five nails; joints, skin and nail edges look natural; no extra fingers, broken fingers, fused fingers, misaligned nails or duplicate nail tips.',
    '4. Clean realistic photography look, soft natural lighting, sharp subject; no plastic toy look, no cartoon, no 3D render, no illustration.',
    '5. Do not copy backgrounds, packaging, hands, tools or props from reference images into the new image, unless the slot explicitly asks for them.',
    '6. No text, letters, numbers, watermark, signature, brand logo, price tag, platform UI, or borders anywhere in the image.',
    '7. When [Design Concept] is present, follow the per-finger list exactly and do not add, remove, recolor, or restyle any decoration.',
  ].join('\n')
}

function listingSlotPrompt(slot: NailSlot, roles: NailReferenceRole[]): string {
  const designIndex = roles.indexOf('design') + 1
  const handIndex = roles.indexOf('hand') + 1
  const hasDesign = designIndex > 0
  const hasHand = handIndex > 0
  const designPhrase = hasDesign
    ? `the press-on nail design in reference image ${designIndex}`
    : 'the press-on nails described in [Design Spec]'
  switch (slot) {
    case 'hero':
      return `[Slot: white-background product hero] Pure seamless white background, soft studio lighting, 10 press-on nails neatly arranged (fan or two rows), showcasing ${designPhrase}; product fills the main frame, edges, textures and rhinestone details are crisp; no hands, people, packaging, props, or text.`
    case 'full-set':
      return `[Slot: full 10-piece set flat lay] Overhead flat lay of the complete 10-piece press-on nail set, showcasing ${designPhrase}: exactly 10 nails arranged in two neat rows of 5 as 5 matched pairs from thumb to pinky; each nail shows its correct size, shape, length, base color, pattern, decorations and finish with crisp edges and texture; soft even studio lighting, clean light neutral background, all 10 nails fully visible and in focus; no hands, people, packaging, props, or text.`
    case 'light-change':
      return `[Slot: dual-lighting finish comparison] One single square image split into two equal side-by-side panels by a thin clean vertical divider with no text labels; both panels showcase the exact same press-on nail design (${designPhrase}) at the same angle and framing: the left panel under soft diffused light, the right panel under directional warm light to reveal the finish shift such as a magnetic cat-eye band, chrome or aurora reflections, or fine glitter sparkle. Keep colors, shape, length, patterns and decorations identical in both panels; clean neutral background, nails fill the frame, crisp macro detail; no hands, people, or text.`
    case 'hand': {
      const lines = [
        '[Slot: hand model wearing shot]',
        `Only one natural hand appears, fingers relaxed with back or side of hand facing the camera, fully showing 5 nails wearing ${designPhrase}.`,
      ]
      if (hasDesign && hasHand) {
        lines.push(
          `Follow reference image ${handIndex} for hand shape, skin tone, pose and lighting, but the nails must be the design from reference image ${designIndex}, not the nails in reference image ${handIndex}.`,
        )
      } else if (hasHand) {
        lines.push(
          `Follow reference image ${handIndex} for hand shape, skin tone, pose and lighting, but generate nails from [Design Spec] and do not copy the original nails in the reference.`,
        )
      } else {
        lines.push(
          'Use a natural, clean, realistic female or neutral hand model; no exaggerated manicure or extra jewelry.',
        )
      }
      lines.push(
        'Clean light neutral background, soft lighting, hand fills the main frame, nails clear and readable; no face, sleeves, other hands, tools, or text.',
      )
      return lines.join('\n')
    }
    case 'lifestyle':
      return `[Slot: lifestyle scene] A natural hand wearing ${designPhrase} in a clean bright everyday scene, holding a coffee cup, resting on a table, turning a book page, or lightly resting on a bag; shallow depth of field with soft blurred background, press-on nails stay sharp and color-accurate; no face or text.`
    case 'detail':
      return `[Slot: detail close-up] Macro close-up of 1-2 press-on nail tips showcasing the material, gradient, cat-eye shimmer, hand-painted lines, rhinestones and metal decorations of ${designPhrase}; clean neutral background, soft lighting, shallow depth of field; no hands, people, or text.`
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
      '[Editing requirements]',
      `1. Edit only the nail area in reference image ${handIndex}: apply the press-on nail design from reference image ${designIndex} accurately to every visible nail, keeping tip colors, patterns, decorations, gloss, shape and length.`,
      `2. Keep the hand pose, finger count and shape, skin tone, wrist, background, lighting, jewelry, cuffs and framing of reference image ${handIndex} unchanged; do not bring the hand, background or props from reference image ${designIndex} into the image.`,
      '3. Nails must connect naturally to the fingers with realistic perspective, proportions and edges; no extra fingers, broken fingers, fused fingers, duplicate or floating nail tips.',
      '4. Realistic photographic texture, keep the clarity and lighting of the reference photo; no plastic look, no cartoon, no 3D render.',
    )
  } else if (hasHand) {
    lines.push(
      '[Editing requirements]',
      `1. Edit only the nail area in reference image ${handIndex}: generate one cohesive set of press-on nails from [Design Spec] and apply it to every visible nail.`,
      `2. Keep the hand pose, finger count and shape, skin tone, wrist, background, lighting, jewelry, cuffs and framing of reference image ${handIndex} unchanged; do not keep the original nail design of the reference.`,
      '3. Nails must connect naturally to the fingers with realistic perspective, proportions and edges; no extra fingers, broken fingers, fused fingers, duplicate or floating nail tips.',
      '4. Realistic photographic texture, keep the clarity and lighting of the reference photo; no plastic look, no cartoon, no 3D render.',
    )
  } else if (hasDesign) {
    lines.push(
      '[Generation requirements]',
      `1. Reference image ${designIndex} is the press-on nail design; generate a natural hand wearing this design with 5 clearly visible nails whose colors, patterns, decorations, shape and length match the reference.`,
      '2. Use a natural, clean, realistic female or neutral hand model with natural hand structure; no face, sleeves, tools, or packaging.',
      '3. Clean light neutral background, soft lighting, hand fills the main frame, nails clear and readable; no plastic look, no cartoon, no 3D render.',
    )
  } else {
    lines.push(
      '[Generation requirements]',
      '1. No reference images for this request: follow [Design Spec] strictly to generate one cohesive set of press-on nails and have a natural hand wear it; 5 nails clearly visible.',
      '2. Use a natural, clean, realistic female or neutral hand model with natural hand structure; no face, sleeves, tools, or packaging.',
      '3. Clean light neutral background, soft lighting, hand fills the main frame, nails clear and readable; no plastic look, no cartoon, no 3D render.',
    )
  }
  if (slot === 'preview-close') {
    lines.push(
      '[Slot: close-up preview] Frame closer to the nails, focusing on the design and details of 2-3 nails, while keeping natural hand structure, pose and background.',
    )
  } else {
    lines.push('[Slot: full-hand preview] Show the full hand and all 5 nails wearing the design.')
  }
  return lines.join('\n')
}

const NO_REFERENCE_QUALITY_RULES =
  'Realistic high-end commercial photography, soft natural lighting, crisp focus and accurate colors. No plastic toy look, no cartoon, no 3D render, no illustration. Do not render any text, letters, numbers, logos, watermarks, price tags, platform UI, or borders. Keep every nail identical to the design above across all fingers.'

function withPeriod(value: string): string {
  const text = value.trim()
  return /[.!?]$/.test(text) ? text : `${text}.`
}

function noReferenceDesignText(draft: NailDraft): string {
  const spec = draft.spec
  const lines = [
    `Nail shape: ${nailShapeEnLabel(spec.shape)} (${spec.shape || 'follow design description'}).`,
    `Nail length: ${nailLengthEnLabel(spec.length)} (${spec.length || 'follow design description'}).`,
    `Size system: ${nailSizeSystemEnLabel(spec.sizeSystem)}${spec.sizes.trim() ? `, ${spec.sizes.trim()}` : ''}.`,
  ]
  if (draft.concept) {
    lines.push(
      `Design name: ${withPeriod(draft.concept.name)}`,
      `Color palette: ${withPeriod(draft.concept.palette)}`,
      `Finish and style: ${withPeriod(draft.concept.style)}`,
      `Decorations: ${withPeriod(draft.concept.decorations)}`,
      `Design notes: ${withPeriod(draft.concept.notes)}`,
      `Overall design brief: ${withPeriod(draft.concept.designPrompt)}`,
      `Exact per-finger design: ${withPeriod(
        draft.concept.fingers.map((finger) => `${finger.finger} — ${finger.detail.trim()}`).join(' '),
      )}`,
    )
  } else {
    if (spec.palette.trim()) lines.push(`Color palette: ${withPeriod(spec.palette)}`)
    if (spec.style.trim()) lines.push(`Finish and style: ${withPeriod(spec.style)}`)
    if (spec.decorations.trim()) lines.push(`Decorations: ${withPeriod(spec.decorations)}`)
    if (spec.notes.trim()) lines.push(`Design notes: ${withPeriod(spec.notes)}`)
    if (draft.designPrompt.trim()) lines.push(`Overall design brief: ${withPeriod(draft.designPrompt)}`)
  }
  return lines.join('\n')
}

/** 无参考图时输出纯描述式生图提示，避免图片模型追问要上传参考图。 */
function noReferenceListingPrompt(slot: NailSlot, draft: NailDraft): string {
  const design = noReferenceDesignText(draft)
  const tail = `${design}\n${NO_REFERENCE_QUALITY_RULES}`
  switch (slot) {
    case 'hero':
      return `Professional studio product photograph of a complete 10-piece press-on nail set on a pure seamless white background with soft studio lighting. All 10 nails are neatly arranged in two clean rows or a fan, product fills the main frame, with crisp edges, surfaces, textures and rhinestone detail sharp and readable. No hands, people, packaging, props, or text.\n${tail}`
    case 'full-set':
      return `Overhead flat lay photograph of the complete 10-piece press-on nail set, showing exactly 10 nails arranged in two neat rows of 5 as 5 matched pairs from thumb to pinky. Each nail shows its correct size, shape, length, base color, pattern, decorations and finish with crisp edges and texture. Soft even studio lighting, clean light neutral background, all 10 nails fully visible and in focus; no hands, people, packaging, props, or text.\n${tail}`
    case 'light-change':
      return `One square image split into two equal side-by-side panels by a thin clean vertical divider with no text labels. Both panels show the exact same press-on nail design from the same angle and framing: the left panel under soft diffused light, the right panel under directional warm light to reveal the finish shift such as a magnetic cat-eye band, chrome or aurora reflections, or fine glitter sparkle. Keep colors, shape, length, patterns and decorations identical in both panels; clean neutral background, nails fill the frame, crisp macro detail; no hands, people, or text.\n${tail}`
    case 'hand':
      return `Realistic close photograph of one natural hand wearing the press-on nail set described below, fingers relaxed with the back or side of the hand facing the camera and all five nails clearly visible. Use a clean, realistic female or neutral hand model with natural hand structure, exactly five fingers and five nails, natural joints and edges; no face, no sleeves, no other hands, no tools, no jewelry unless specified. Clean light neutral background, soft lighting, hand fills the main frame, nails sharp and readable; no text.\n${tail}`
    case 'lifestyle':
      return `Clean bright lifestyle photograph of one natural hand wearing the press-on nail set described below, holding a coffee cup, resting on a table, turning a book page, or lightly resting on a bag. Shallow depth of field with a soft blurred background, press-on nails remain sharp and color-accurate; no face, no people, no text.\n${tail}`
    case 'detail':
      return `Macro close-up photograph of 1-2 press-on nail tips showcasing the material, gradient, cat-eye shimmer, hand-painted lines, rhinestones and metal decorations of the design described below. Clean neutral background, soft lighting, shallow depth of field, crisp detail; no hands, people, or text.\n${tail}`
    default:
      return ''
  }
}

function noReferencePreviewPrompt(slot: NailSlot, draft: NailDraft): string {
  const design = noReferenceDesignText(draft)
  const framing =
    slot === 'preview-close'
      ? 'Frame closer to the nails, focusing on 2-3 nails and their details while keeping natural hand structure and a clean background.'
      : 'Show the complete hand and all five nails wearing the design.'
  return `Realistic photograph of one natural hand wearing the press-on nail set described below, hand relaxed with the back or side of the hand facing the camera so all five nails are clearly visible. Use clean realistic hand structure with exactly five fingers and five nails, natural joints and edges; no face, no sleeves, no other hands, no tools, no packaging. Clean light neutral background, soft lighting, hand fills the main frame, nails sharp and readable. ${framing}\n${design}\n${NO_REFERENCE_QUALITY_RULES}`
}

/** 生成单个槽位的完整英文提示词；合成卡槽位返回空字符串。 */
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
  if (
    slot === 'whats-included' ||
    slot === 'size-guide' ||
    slot === 'apply-guide' ||
    slot === 'brand-card' ||
    slot === 'spec-card'
  ) {
    return ''
  }
  if (roles.length === 0) {
    return draft.mode === 'preview' ? noReferencePreviewPrompt(slot, draft) : noReferenceListingPrompt(slot, draft)
  }
  if (draft.mode === 'preview') {
    return [
      referenceDescription(roles, true),
      '',
      '[Design Spec]',
      ...specLines(draft),
      '',
      previewPrompt(slot, roles),
      '',
      commonConstraints(roles),
    ].join('\n')
  }
  const slotPrompt = listingSlotPrompt(slot, roles)
  if (!slotPrompt) return ''
  return [
    'You are a professional press-on nails product photographer and e-commerce visual designer. Generate one image for a product listing.',
    referenceDescription(roles, false),
    '',
    '[Design Spec]',
    ...specLines(draft),
    '',
    slotPrompt,
    '',
    commonConstraints(roles),
  ].join('\n')
}
