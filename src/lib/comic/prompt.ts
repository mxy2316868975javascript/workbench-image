/**
 * 古风双格单格 Prompt。
 *
 * 每格只允许一句粗黑大字，由 Canvas 排版层绘制；画面本身严格无字。
 */
import type { GenParams } from '../types'

/**
 * 古风双格大字：圆润扁平古风卡通，固定圆脸小女孩，顶部留给粗黑大字。
 */
export const CLASSIC_VISUAL_DNA =
  'Cute rounded flat cartoon illustration, soft thick dark-brown outlines, warm muted palette (cream, terracotta, sage green, dusty blue, soft pink), simple storybook backgrounds, gentle cel shading, big-head chibi proportions, calm deadpan mood. Chinese ancient costume storybook, warm and slightly humorous. No 3D render, no photorealism, no commercial vector infographic, no PPT look, no gradients on characters, no photo texture.'

export const CLASSIC_CHARACTER =
  'The same ancient Chinese little girl in every panel: round chubby face, straight fringe, dark hair in a bun or twin buns, small half-lidded eyes, tiny nose, big head and short body. Keep her facial identity identical across all panels (face shape, fringe, eye shape, hair), but change her expression to match each scene: curious, annoyed, confused, sad, relieved, calm. Do not reuse the same deadpan expression in every panel. Change costume, hair accessories, props and scene as described.'

/** 同一个人物，现代服装与城市场景；保留圆脸、齐刘海、半睁眼和扁平画风。 */
export const CLASSIC_MODERN_VISUAL_DNA =
  'Cute rounded flat cartoon illustration, soft thick dark-brown outlines, warm muted palette (cream, terracotta, sage green, dusty blue, soft pink), modern Chinese everyday life storybook, simple city or home backgrounds, gentle cel shading, big-head chibi proportions, calm deadpan mood. No 3D render, no photorealism, no commercial vector infographic, no PPT look, no photo texture.'

export const CLASSIC_MODERN_CHARACTER =
  'The same Chinese little girl in every panel: round chubby face, straight fringe, dark hair in a bun or twin buns, small eyes, tiny nose, big head and short body, modern everyday clothing (sweater, coat, pajamas). Keep her facial identity identical across all panels (face shape, fringe, eye shape, hair), but change her expression to match each scene: curious, annoyed, confused, sad, relieved, calm. Do not reuse the same deadpan expression in every panel. Change outfit, props and scene as described. No ancient costume.'

export type ClassicSceneEra = 'auto' | 'modern' | 'ancient'

function detectSceneEra(visual: string): 'modern' | 'ancient' {
  if (
    /(现代|城市|地铁|办公室|工位|公司|手机|电脑|键盘|毛衣|卫衣|咖啡|街道|公交|出租|沙发|客厅|卧室|镜子)/.test(
      visual,
    )
  ) {
    return 'modern'
  }
  return 'ancient'
}

export interface ClassicPanelPromptInput {
  visual: string
  slot: 'top' | 'bottom'
  index: number
  total: number
  /** 第一格生成后作为后续格子的角色参考 */
  hasReference?: boolean
  /** 场景年代；auto 按画面描述判断 */
  sceneEra?: ClassicSceneEra
}

export function buildClassicPanelPrompt(input: ClassicPanelPromptInput): string {
  const visual = input.visual.trim()
  if (!visual) throw new Error('这一格缺少无字画面描述')
  const era =
    input.sceneEra && input.sceneEra !== 'auto' ? input.sceneEra : detectSceneEra(visual)
  return [
    'Generate one standalone 3:2 horizontal illustration for a 3:4 vertical two-panel Chinese social post.',
    '',
    'Visual style:',
    era === 'modern' ? CLASSIC_MODERN_VISUAL_DNA : CLASSIC_VISUAL_DNA,
    '',
    'Recurring character:',
    era === 'modern' ? CLASSIC_MODERN_CHARACTER : CLASSIC_CHARACTER,
    '',
    'Expression:',
    'Follow the scene and vary across panels. Do not reuse the same deadpan face in every panel; show the emotion described in the scene (curious, annoyed, confused, sad, relieved, etc.).',
    '',
    `Panel ${input.index + 1} of ${input.total} (${input.slot === 'top' ? 'upper' : 'lower'} panel). Keep the same character, art style and palette as the other panels.`,
    '',
    'Scene:',
    visual,
    '',
    'Composition:',
    'Full-bleed background. Put the character in the lower two-thirds. Keep the upper 20% as a simple, uncluttered, light background for a large caption; do not put important details there. Only the recurring girl appears: no other people, no second character, no disembodied hands, no crowd.',
    '',
    'Strictly no text:',
    'NO Chinese characters, NO letters, NO numbers, NO labels, NO annotations, NO captions, NO watermark, NO signature, NO speech bubble containing words, NO border, NO frame. Do not draw any writing or typography of any kind.',
    ...(input.hasReference
      ? [
          '',
          'Reference image:',
          'Keep the same face, outline thickness, art style and palette as the reference image. Change only the costume, hair accessories and scene described above.',
        ]
      : []),
  ].join('\n')
}

export function buildComicPanelParams(): GenParams {
  return {
    size: '1536x1024',
    quality: 'high',
    background: 'auto',
    output_format: 'png',
  }
}

