/**
 * ADHD 卡片插画 Prompt：只画无字线稿，成品里缩成右下角小图，不抢文字。
 */
import { XIAOHEI_NOTEXT_ANATOMY, buildIpBlock, type ShotPromptIp } from './prompt'

export const ADHD_VISUAL_DNA =
  'Minimal black hand-drawn line illustration on pure white background. One dark ink line, slightly wobbly strokes, almost no fill, at most one warm yellow accent (#F5C518). Flat, quiet, lots of clean white space. No gradients, no shadows, no paper texture, no commercial vector style, no cute mascot poster.'

export interface AdhdPanelPromptInput {
  visual: string
  ip?: ShotPromptIp
  index: number
  total: number
}

export function buildAdhdPanelPrompt(input: AdhdPanelPromptInput): string {
  const visual = input.visual.trim()
  if (!visual) throw new Error('这张卡缺少画面描述')
  const xiaohei = !input.ip || input.ip.mode === 'xiaohei'
  return [
    'Generate one standalone 3:2 horizontal illustration for an ADHD-friendly action card.',
    '',
    'Visual DNA:',
    ADHD_VISUAL_DNA,
    '',
    'Recurring IP character:',
    buildIpBlock(input.ip),
    '',
    `Card ${input.index + 1} of ${input.total}. Keep the same character, line weight and palette across the whole deck.`,
    '',
    'Scene:',
    visual,
    '',
    'Composition:',
    'One clear action per image. Center the subject with generous white margin; the image will be cropped to a small square in the lower-right corner of the card. Keep the character around 40%-60% of the canvas.',
    'Only the recurring IP character appears. No other people, no second character, no crowd, no silhouettes of other people.',
    ...(xiaohei ? ['Anatomy:', XIAOHEI_NOTEXT_ANATOMY] : []),
    '',
    'Strictly no text:',
    'NO Chinese characters, NO letters, NO numbers, NO labels, NO annotations, NO captions, NO watermark, NO signature, NO speech bubble containing words, NO border, NO frame. Do not draw any writing or typography of any kind.',
  ].join('\n')
}
