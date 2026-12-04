/**
 * 提示词预设：只是可编辑的初始文本，不参与运行时拼接。
 * 应用后 prompt / negativePrompt / size 会写进镜头，用户可继续修改。
 */
export interface PromptPreset {
  id: string
  name: string
  prompt: string
  negativePrompt: string
  size: string
  tags: string[]
}

const PROFESSIONAL_NEGATIVE = `round face, chubby cheeks, full cheeks, baby face, childlike, teen, childish, stern, serious, angry, scary, frowning, frown, glare, cold, intimidating, grim, horror, villain, evil, harsh shadows, heavy makeup, dark circles, male, man, beard, letter A, extra letters, text on the hoodie, duplicate logo, deformed glasses, extra fingers, deformed hand, watermark, low quality, blurry`

interface ProfessionalRoleSeed {
  id: string
  name: string
  face: string
  hair: string
  glasses: string
  cue: string
  expression: string
  codeRain: 'green' | 'red'
  cap: 'black' | 'deep red'
  bokeh: string
}

function buildProfessionalRolePrompt(role: ProfessionalRoleSeed): string {
  return `Professional 3D cartoon portrait of a young adult Chinese woman in her late 20s to early 30s, ${role.face}, ${role.hair}, ${role.glasses}, ${role.cue}, original character design, Pixar/Disney animation style, head-and-shoulders portrait, polished, competent, intelligent, warm friendly approachable expression, relaxed eyebrows, kind confident eyes, ${role.expression}, looking at camera, wearing a ${role.cap} baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, a deep crimson red hoodie, dark background with ${role.codeRain} Matrix digital code rain and subtle ${role.bokeh} bokeh, warm rim light from the left, soft cinematic professional headshot lighting, highly detailed, centered composition, square 1:1`
}

/** 专业角色预设配置：后续增删角色只改这个数组，不用动运行时逻辑。 */
const PROFESSIONAL_ROLE_SEEDS: ProfessionalRoleSeed[] = [
  {
    id: 'avatar-professional-analyst',
    name: '冷静分析师',
    face: 'long oval face, defined jawline, high cheekbones',
    hair: 'low black ponytail',
    glasses: 'thin black rectangular glasses',
    cue: 'holding a slim tablet, calm analytical presence',
    expression: 'calm confident closed-mouth smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'data dashboard',
  },
  {
    id: 'avatar-professional-creative-director',
    name: '创意总监',
    face: 'heart-shaped face, defined jawline',
    hair: 'short textured black bob',
    glasses: 'bold black rectangular glasses',
    cue: 'holding a stylus, creative director presence',
    expression: 'creative warm smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'color swatch',
  },
  {
    id: 'avatar-professional-product-lead',
    name: '产品负责人',
    face: 'soft oval face, defined jawline',
    hair: 'shoulder-length black hair',
    glasses: 'thin black glasses',
    cue: 'holding a smartphone, product lead presence',
    expression: 'confident warm smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'product wireframe',
  },
  {
    id: 'avatar-professional-tech-lead',
    name: '技术负责人',
    face: 'long oval face, sharp defined jawline',
    hair: 'high black ponytail',
    glasses: 'clear glasses',
    cue: 'mechanical keyboard in the soft foreground, tech lead presence',
    expression: 'friendly confident smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'terminal',
  },
  {
    id: 'avatar-professional-investor',
    name: '投资合伙人',
    face: 'elegant oval face, high cheekbones, defined jawline',
    hair: 'long straight black hair',
    glasses: 'thin gold-rim glasses',
    cue: 'confident investor presence',
    expression: 'warm confident smile',
    codeRain: 'red',
    cap: 'deep red',
    bokeh: 'financial chart',
  },
  {
    id: 'avatar-professional-brand-founder',
    name: '品牌主理人',
    face: 'oval face, defined jawline',
    hair: 'sleek low black bun',
    glasses: 'thin black glasses',
    cue: 'brand founder presence',
    expression: 'warm brand-host smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'moodboard',
  },
  {
    id: 'avatar-professional-designer',
    name: '独立设计师',
    face: 'heart-shaped face, soft defined jawline',
    hair: 'asymmetrical black bob',
    glasses: 'round thin black glasses',
    cue: 'holding a color swatch fan, designer presence',
    expression: 'creative friendly smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'color palette',
  },
  {
    id: 'avatar-professional-counselor',
    name: '心理咨询师',
    face: 'soft oval face, gentle defined jawline',
    hair: 'low black ponytail',
    glasses: 'thin black glasses',
    cue: 'warm empathetic counselor presence',
    expression: 'calm empathetic smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'warm room',
  },
  {
    id: 'avatar-professional-lawyer',
    name: '律师顾问',
    face: 'long oval face, defined jawline',
    hair: 'sleek low black bun',
    glasses: 'thin rectangular black glasses',
    cue: 'legal advisor presence',
    expression: 'confident reassuring smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'law book',
  },
  {
    id: 'avatar-professional-health-advisor',
    name: '健康顾问',
    face: 'oval face, defined jawline',
    hair: 'high black ponytail',
    glasses: 'clear glasses',
    cue: 'health consultant presence',
    expression: 'warm supportive smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'clean wellness',
  },
  {
    id: 'avatar-professional-finance-host',
    name: '财经主播',
    face: 'oval face, high cheekbones, defined jawline',
    hair: 'shoulder-length black hair',
    glasses: 'thin black glasses',
    cue: 'financial host presence',
    expression: 'bright confident smile',
    codeRain: 'red',
    cap: 'deep red',
    bokeh: 'studio chart',
  },
  {
    id: 'avatar-professional-tech-journalist',
    name: '科技记者',
    face: 'heart-shaped face, defined jawline',
    hair: 'short black bob',
    glasses: 'thin black glasses',
    cue: 'tech journalist presence',
    expression: 'curious friendly smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'newsroom',
  },
  {
    id: 'avatar-professional-educator',
    name: '教育培训师',
    face: 'soft oval face, defined jawline',
    hair: 'low black ponytail',
    glasses: 'round thin black glasses',
    cue: 'educator presence',
    expression: 'warm encouraging smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'classroom book',
  },
  {
    id: 'avatar-professional-operations-lead',
    name: '运营负责人',
    face: 'oval face, defined jawline',
    hair: 'low black bun',
    glasses: 'thin black glasses',
    cue: 'operations lead presence',
    expression: 'confident friendly smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'dashboard',
  },
  {
    id: 'avatar-professional-sales-director',
    name: '销售总监',
    face: 'long oval face, defined jawline',
    hair: 'sleek shoulder-length black hair',
    glasses: 'thin black glasses',
    cue: 'sales director presence',
    expression: 'confident warm smile',
    codeRain: 'red',
    cap: 'deep red',
    bokeh: 'CRM chart',
  },
  {
    id: 'avatar-professional-hr',
    name: '人力资源',
    face: 'soft oval face, defined jawline',
    hair: 'low black ponytail',
    glasses: 'thin black glasses',
    cue: 'HR presence',
    expression: 'warm approachable smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'office',
  },
  {
    id: 'avatar-professional-founder',
    name: '创业者',
    face: 'heart-shaped face, defined jawline',
    hair: 'high black ponytail',
    glasses: 'clear glasses',
    cue: 'startup founder presence',
    expression: 'energetic warm smile',
    codeRain: 'green',
    cap: 'black',
    bokeh: 'startup office',
  },
]

const PROFESSIONAL_ROLE_PRESETS: PromptPreset[] = PROFESSIONAL_ROLE_SEEDS.map((role) => ({
  id: role.id,
  name: `专业头像 · ${role.name}`,
  prompt: buildProfessionalRolePrompt(role),
  negativePrompt: PROFESSIONAL_NEGATIVE,
  size: '1024x1024',
  tags: ['头像', '女性', '专业', role.name],
}))

export const PROMPT_PRESETS: PromptPreset[] = [
  {
    id: 'avatar-female-3d',
    name: '女性头像 · 3D 卡通',
    prompt: `3D cartoon avatar of a young adult Chinese woman in her early 20s, original character design, Pixar/Disney animation style, feminine facial features, long eyelashes, high ponytail, half-body bust portrait, looking at camera with a confident slight smile, wearing a black baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, thick black rectangular glasses, a deep crimson red hoodie, right hand resting on her chin, dark background with green Matrix digital code rain, soft bokeh, neon-green rim light from the left, cinematic lighting, highly detailed, centered composition, square 1:1`,
    negativePrompt: `male, man, masculine, beard, stubble, letter A, extra letters, text on the hoodie, duplicate logo, deformed glasses, extra fingers, deformed hand, watermark, low quality, blurry, photorealistic, black hoodie`,
    size: '1024x1024',
    tags: ['头像', '女性', '3D'],
  },
  {
    id: 'avatar-female-25d',
    name: '女性头像 · 2.5D 赛博',
    prompt: `2.5D semi-realistic cyberpunk avatar of a young adult Chinese woman in her mid-20s, original character design, sharp feminine features, long dark hair, subtle eyeliner, confident smirk, looking at camera, wearing a deep red baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, thin black rectangular glasses, a deep red techwear hoodie, arms crossed, dark red and black background with red Matrix digital code rain, neon red and gold rim light, cinematic lighting, highly detailed, centered composition, square 1:1`,
    negativePrompt: `male, man, masculine, beard, stubble, letter A, extra letters, text on the hoodie, duplicate logo, deformed glasses, extra fingers, watermark, low quality, blurry, 3D cartoon`,
    size: '1024x1024',
    tags: ['头像', '女性', '2.5D'],
  },
  {
    id: 'avatar-female-2d',
    name: '女性头像 · 2D 动漫',
    prompt: `2D anime-style illustration avatar of a young adult Chinese woman, original character design, cel-shaded, bold clean line art, feminine facial features, high ponytail, playful confident smile, half-body bust portrait, wearing a black baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, round black glasses, a deep crimson red hoodie, one hand adjusting the cap brim, dark background with green Matrix digital code rain, neon green and gold rim light, vibrant colors, highly detailed, centered composition, square 1:1`,
    negativePrompt: `male, man, masculine, beard, stubble, letter A, extra letters, text on the hoodie, duplicate logo, deformed glasses, extra fingers, watermark, low quality, blurry, 3D render, photorealistic`,
    size: '1024x1024',
    tags: ['头像', '女性', '2D'],
  },
  {
    id: 'avatar-female-2d-twintails',
    name: '女性头像 · 2D 双马尾',
    prompt: `2D anime-style illustration avatar of a playful Chinese woman in her early 20s, twin tails, round black glasses, big expressive eyes, cheerful smile, cel-shaded, bold clean line art, half-body bust portrait, wearing a black baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, a deep crimson red hoodie, one hand raised near her cheek making a small peace sign with glossy bright red manicured nails clearly visible, elegant fingers, dark background with green Matrix digital code rain, neon green and gold rim light, vibrant colors, highly detailed, centered composition, square 1:1`,
    negativePrompt: `male, man, masculine, beard, stubble, bare nails, no nail polish, chipped nail polish, gloves, letter A, extra letters, text on the hoodie, duplicate logo, deformed glasses, extra fingers, deformed hand, watermark, low quality, blurry, 3D render, photorealistic`,
    size: '1024x1024',
    tags: ['头像', '女性', '2D', '双马尾'],
  },
  {
    id: 'avatar-professional-advisor',
    name: '专业头像 · 知性顾问',
    prompt: `Professional 3D cartoon portrait of a young adult Chinese woman in her late 20s to early 30s, long oval face, defined jawline, slender mature proportions, high cheekbones, low black ponytail, thin black rectangular glasses, original character design, Pixar/Disney animation style, head-and-shoulders portrait, polished, competent, intelligent, warm friendly approachable expression, relaxed eyebrows, kind confident eyes, gentle smile, looking at camera, wearing a black baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, a deep crimson red hoodie, dark background with green Matrix digital code rain, soft bokeh, warm rim light from the left, soft cinematic professional headshot lighting, highly detailed, centered composition, square 1:1, calm confident closed-mouth smile`,
    negativePrompt: PROFESSIONAL_NEGATIVE,
    size: '1024x1024',
    tags: ['头像', '女性', '专业'],
  },
  {
    id: 'avatar-professional-lead',
    name: '专业头像 · 干练主理人',
    prompt: `Professional 3D cartoon portrait of a young adult Chinese woman in her late 20s to early 30s, slender face, sharp defined jawline, high cheekbones, mature adult proportions, sleek short black bob, thin black glasses, original character design, Pixar/Disney animation style, head-and-shoulders portrait, polished, competent, intelligent, warm friendly approachable expression, relaxed eyebrows, kind confident eyes, gentle smile, looking at camera, wearing a deep red baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, a deep crimson red hoodie, dark background with red Matrix digital code rain, soft bokeh, warm rim light from the left, soft cinematic professional headshot lighting, highly detailed, centered composition, square 1:1, confident warm smile, leadership presence`,
    negativePrompt: PROFESSIONAL_NEGATIVE,
    size: '1024x1024',
    tags: ['头像', '女性', '专业'],
  },
  {
    id: 'avatar-professional-specialist',
    name: '专业头像 · 温柔专家',
    prompt: `Professional 3D cartoon portrait of a young adult Chinese woman in her late 20s to early 30s, elongated oval face, soft but defined jawline, refined adult features, shoulder-length black hair tucked behind one ear, thin black glasses, original character design, Pixar/Disney animation style, head-and-shoulders portrait, polished, competent, intelligent, warm friendly approachable expression, relaxed eyebrows, kind confident eyes, gentle smile, looking at camera, wearing a black baseball cap with a single glowing gold capital letter "M" centered on the front, no other text or logos, a deep crimson red hoodie, dark background with green Matrix digital code rain, soft bokeh, warm rim light from the left, soft cinematic professional headshot lighting, highly detailed, centered composition, square 1:1, gentle professional smile, calm expert presence`,
    negativePrompt: PROFESSIONAL_NEGATIVE,
    size: '1024x1024',
    tags: ['头像', '女性', '专业'],
  },
  ...PROFESSIONAL_ROLE_PRESETS,
]
