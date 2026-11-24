import type { BuiltinTemplate, GenParams, TemplateField } from '../types'
/* ---------------- ecom-pdp 内置模板 ---------------- */

/** Campaign Style Lock：视觉方向 → 风格锁定段落（默认值来自技能原文） */
const STYLE_LOCKS: Record<string, string> = {
  auto: 'consistent premium cross-border ecommerce visual system across the entire image set; fixed palette of clean off-white background, deep charcoal text, one product-matched accent color, and one soft secondary accent; neutral-cool studio lighting; modern geometric sans-serif headline placeholders only; consistent rounded rectangular info labels; consistent thin-line icon style; clean high-end product photography mixed with minimal infographic elements; stable product scale and placement; generous whitespace; fixed color palette, single font system, stable backgrounds, consistent lighting, matched icon styles',
  tech: 'consistent premium tech ecommerce visual system; deep navy-to-charcoal gradient background, electric blue accent color, silver product highlights; cool studio lighting with crisp specular reflections; modern geometric sans-serif headline placeholders; thin-line tech icon style; stable product scale and placement; generous whitespace',
  home: 'clean household care ecommerce visual system; bright airy white background, soft mint and sky-blue accent palette; natural soft daylight; rounded friendly info cards; consistent thin-line icon style; fresh tidy scene styling; stable product scale and placement',
  gift: 'warm gift editorial ecommerce visual system; cream and blush palette with gold foil accents; soft warm lighting with gentle shadows; elegant serif-feel headline placeholders; delicate ribbon and packaging styling; consistent premium gift presentation',
  outdoor: 'outdoor lifestyle ecommerce visual system; natural golden-hour daylight, earthy terrain palette with one saturated accent; rugged authentic textures; adventure-scene styling; product shown in genuine outdoor use; stable scale and placement',
}

/** 转化驱动力 → 驱动声明段落 */
const DRIVER_LINES: Record<string, string> = {
  visual: 'Conversion driver: Visual-Driven — stop the scroll in 1 second; communicate style, texture, finish and giftability through the visual itself.',
  pain: 'Conversion driver: Pain-Driven — sequence: problem snapshot, solution mechanism, benefit proof, trust frame, offer + CTA; make the problem concrete and the relief obvious.',
  emotion: 'Conversion driver: Emotion-Value-Driven — identity narrative, symbolic payoff, social or gifting cue, low-friction CTA with emotional reinforcement.',
}

interface EcomImageType {
  value: string
  label: string
  frame: string
  composition: string
  size: string
}

/** 图片类型：主图 5 种（1024x1024）+ 详情页 10 种（1024x1536，来自技能通用 PDP 序列） */
const IMAGE_TYPES: EcomImageType[] = [
  {
    value: 'hero-thumb', label: '主图 · 首屏冲击（Thumb-stop）', size: '1024x1024',
    frame: 'Hero image #1 (thumb-stop visual claim): make the shopper understand the core value in 1 second while scrolling a marketplace feed.',
    composition: 'centered hero product shot on clean background, generous negative space, single bold focal point, mobile-thumbnail safe margins, main-image composition',
  },
  {
    value: 'hero-feature', label: '主图 · 卖点特写', size: '1024x1024',
    frame: 'Hero image #2 (key feature close-up): spotlight the single most persuasive feature so shoppers grasp it without reading.',
    composition: 'tight macro close-up on the key feature area, thin-line callout labels pointing to details, product partially visible for context',
  },
  {
    value: 'hero-scene', label: '主图 · 场景适配', size: '1024x1024',
    frame: 'Hero image #3 (use scenario fit): show the product in its real usage context so buyers can place it in their own life.',
    composition: 'lifestyle scene with the product in natural use, shallow depth of field, product clearly the subject, environment cropped for mobile',
  },
  {
    value: 'hero-compare', label: '主图 · 新旧对比', size: '1024x1024',
    frame: 'Hero image #4 (ordinary vs upgraded comparison): contrast the ordinary option against this product on observable differences.',
    composition: 'clean split-frame comparison, left = ordinary alternative, right = this product, thin vertical divider, short verdict labels above each side',
  },
  {
    value: 'hero-offer', label: '主图 · 优惠+CTA', size: '1024x1024',
    frame: 'Hero image #5 (offer close): bundle, guarantee and CTA closing frame that makes action easy.',
    composition: 'product with bundle items arranged neatly, offer banner placeholder area at the bottom, minimal CTA badge, risk-reassurance cue',
  },
  {
    value: 'detail-promise', label: '详情页 · 首屏承诺', size: '1024x1536',
    frame: 'PDP detail #1 (above-the-fold promise): who it helps and what problem or desire it solves, shown as a vertical scroll-stopper.',
    composition: 'vertical mobile-first scroll-stopper, product hero with promise headline area, strong top-to-bottom reading hierarchy',
  },
  {
    value: 'detail-pain', label: '详情页 · 痛点放大', size: '1024x1536',
    frame: 'PDP detail #2 (pain / desire amplification): make the current inconvenience, risk or loss concrete and visual before the relief appears.',
    composition: 'problem scene in the upper area, visual contrast toward the relief below, thin infographic arrows connecting pain points to outcomes',
  },
  {
    value: 'detail-mechanism', label: '详情页 · 原理图解', size: '1024x1536',
    frame: 'PDP detail #3 (mechanism explanation): show how the product works, explained visually without long text.',
    composition: 'exploded or cutaway diagram style, numbered thin-line callouts, internal structure highlighted, clean sectioned layout',
  },
  {
    value: 'detail-benefits', label: '详情页 · 卖点堆栈', size: '1024x1536',
    frame: 'PDP detail #4 (benefit stack): present 2-4 scan-friendly functional benefits as an icon-driven grid.',
    composition: 'icon plus short-label grid, consistent rounded info cards, one benefit per card, balanced vertical rhythm',
  },
  {
    value: 'detail-steps', label: '详情页 · 使用步骤', size: '1024x1536',
    frame: 'PDP detail #5 (usage steps): 3-4 simple steps shown as a numbered visual sequence.',
    composition: 'numbered step-by-step layout with a small product scene per step, step numbers as large visual anchors',
  },
  {
    value: 'detail-scenario', label: '详情页 · 场景覆盖', size: '1024x1536',
    frame: 'PDP detail #6 (scenario coverage): where, when and who uses it, showing the before / after state across contexts.',
    composition: 'multi-panel scene grid, consistent crop and styling per panel, labels naming each scenario',
  },
  {
    value: 'detail-compare', label: '详情页 · 对比图（必须）', size: '1024x1536',
    frame: 'PDP detail #7 (mandatory comparison frame): ordinary option vs this product, based on observable differences only.',
    composition: 'two-column comparison table layout with thin dividers, verdict labels per row, product rendered on the winning side',
  },
  {
    value: 'detail-review', label: '详情页 · 用户好评（必须）', size: '1024x1536',
    frame: 'PDP detail #8 (mandatory customer review frame): dedicated social-proof frame with a 5-star review-style quote.',
    composition: 'review-card layout, five-star rating graphic, short quote placeholder, avatar placeholder circle, authentic marketplace review styling',
  },
  {
    value: 'detail-trust', label: '详情页 · 信任背书', size: '1024x1536',
    frame: 'PDP detail #9 (trust stack): materials, packaging, warranty and proof placeholders that de-risk the purchase.',
    composition: 'trust-badge grid with thin-line icons and short guarantee labels, packaging shot included, credible balanced layout',
  },
  {
    value: 'detail-faq', label: '详情页 · FAQ+CTA', size: '1024x1536',
    frame: 'PDP detail #10 (FAQ & CTA close): answer the top concerns and close with the offer plus a clear CTA.',
    composition: 'Q&A list layout with concise question lines, bottom CTA banner placeholder, risk-reversal badge near the CTA',
  },
]

export const ECOM_FIELDS: TemplateField[] = [
  { key: 'product', label: '产品名称与品类', type: 'text', required: true, placeholder: '例：便携榨汁杯 / 厨房小电器' },
  {
    key: 'market', label: '目标市场与渠道', type: 'select',
    options: ['Amazon US', 'Shopify 独立站', 'TikTok Shop', 'Walmart', '通用电商'],
  },
  {
    key: 'driver', label: '转化驱动力', type: 'select',
    options: ['Visual-Driven 视觉驱动', 'Pain-Driven 痛点驱动', 'Emotion-Value 情绪价值'],
  },
  { key: 'sellingPoints', label: '核心卖点（2-3 个）', type: 'textarea', required: true, placeholder: '例：30 秒出汁可清洗；Type-C 充电 12 杯续航；食品级材质' },
  { key: 'buyer', label: '买家与使用场景', type: 'textarea', placeholder: '例：健身人群在办公室/通勤路上快速补充蔬果摄入' },
  { key: 'headline', label: '图内主文案（英文 3-7 词，留空用占位）', type: 'text', placeholder: '例：Fresh Juice, Anywhere' },
  {
    key: 'style', label: '视觉方向', type: 'select',
    options: ['自动匹配', '高级科技感', '清新家居', '暖调礼品', '户外生活方式'],
  },
  { key: 'imageType', label: '图片类型', type: 'select', required: true, options: IMAGE_TYPES.map((t) => t.label) },
]

const STYLE_KEY_BY_LABEL: Record<string, string> = {
  '自动匹配': 'auto', '高级科技感': 'tech', '清新家居': 'home', '暖调礼品': 'gift', '户外生活方式': 'outdoor',
}
const DRIVER_KEY_BY_LABEL: Record<string, string> = {
  'Visual-Driven 视觉驱动': 'visual', 'Pain-Driven 痛点驱动': 'pain', 'Emotion-Value 情绪价值': 'emotion',
}

function buildEcomPrompt(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const product = values.product?.trim() || 'the product'
  const sellingPoints = values.sellingPoints?.trim() || 'the key differentiators shown in the reference'
  const buyer = values.buyer?.trim() || 'the typical buyer of this product category, in a realistic daily scenario'
  const market = values.market?.trim() || 'general ecommerce'
  const driverKey = DRIVER_KEY_BY_LABEL[values.driver ?? ''] ?? 'visual'
  const styleKey = STYLE_KEY_BY_LABEL[values.style ?? ''] ?? 'auto'
  const imageType = IMAGE_TYPES.find((t) => t.label === values.imageType) ?? IMAGE_TYPES[0]
  const headline = values.headline?.trim()

  const lines: string[] = [
    // 1. Campaign Style Lock（多图任务必填，固定复用）
    `Campaign Style Lock: ${STYLE_LOCKS[styleKey]}.`,
    '',
    // 2. Frame objective + conversion job + driver
    `Frame objective: ${imageType.frame}`,
    DRIVER_LINES[driverKey],
    '',
    // 3. Product, buyer scenario, scene
    `Product: ${product}.`,
    `Key selling points: ${sellingPoints}.`,
    `Target buyer & scenario: ${buyer}.`,
    `Market & channel: ${market}; follow that platform's main-image and detail-page visual conventions.`,
    '',
    // 4. On-image copy（Image Copy Gate：短文案、大字、强层级）
    headline
      ? `On-image headline: "${headline}".`
      : 'On-image headline: short readable 3-7 word English headline placeholder.',
    'On-image labels: 2-4 concise English labels derived from the key selling points, each under 3 words.',
    'Proof / offer line: include only if evidence-backed; otherwise omit.',
    '',
    // 5. Composition / camera / hierarchy
    `Composition: ${imageType.composition}; strong visual hierarchy, product never cropped at edges, mobile-first readability.`,
    '',
    // 6. Lighting / color / material / texture
    `Lighting & color: follow the Campaign Style Lock lighting and palette; render the product's true material and texture faithfully.`,
    '',
    // 7. Realism level & platform fit
    `Realism: photorealistic commercial product photography, ecommerce platform fit for ${market}.`,
    '',
    // 8. Size / aspect ratio
    `Aspect ratio: ${imageType.size} ${imageType.size === '1024x1536' ? '(vertical portrait detail frame)' : '(square main image)'}.`,
    '',
    // 9. Cleanliness constraints
    'Cleanliness constraints: clean layout with short readable headline placeholders, concise labels only; uncluttered composition; stable background; no watermarks; no third-party brand logos or platform badges.',
  ]

  return { prompt: lines.join('\n'), params: { size: imageType.size } }
}

export const ECOM_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-ecom-pdp',
  name: '跨境电商详情页 / 主图（ecom-pdp）',
  description:
    '来自 1click-ecom-detailpage 技能：转化驱动力诊断 + Campaign Style Lock + 主图 5 种 / 详情页 10 种图片类型，产出可直接执行的英文生图 Prompt（详情页自动 1024×1536）',
  builtin: true,
  note: '模板默认关闭平台合规审查：对比图与好评图允许模拟营销内容（技能规则），请在发布前自行核实事实。详情页类型自动使用 1024×1536 竖版；多张详情页请保持同一视觉方向以复用 Style Lock。',
  fields: ECOM_FIELDS,
  build: buildEcomPrompt,
}


