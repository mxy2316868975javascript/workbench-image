/** 链接拆解单张生图提示词：画风 + 画面 + 要绘制的文字 + 署名。纯逻辑，便于单测。 */
import { stripAuthorLines } from './author-filter.ts'
import { isNoiseCoverLine } from './cover-brief.ts'
import { formatStructureLock } from './page-structure.ts'
import type { LinkPromptOverrides } from './policy-retry.ts'
import { XHS_PUBLISH_SPEC } from './publish-spec.ts'
import { DEFAULT_LINK_STYLE_NOTE } from './style-presets.ts'
import type { GenerationConfig, LinkImagePlan, LinkSource } from './types'

export type LinkImageLanguage = 'zh' | 'en'

const COVER_VARIATION_HINTS = [
  '近景构图：拉近主体，简化背景，换一个不同于原图的视角',
  '中景构图：把主体放进新的生活化场景，增加新道具和前后景层次',
  '斜俯视或广角构图：突出环境空间，主体用新动作和站位',
  '低角度仰视构图：强化主体气势，换新背景和光影方向',
  '对角线构图：主体偏一侧留出文字区，加入新的环境元素和小装饰',
  '特写加局部场景构图：聚焦一个动作或细节，背景用新色块或新纹样',
]

const PAGE_SURFACE_HINTS = [
  '背景细节：换一组与原图不同的环境元素和小道具，分格和文字位置不变',
  '配色：换一套协调的主色、辅色和光影氛围，版式不动',
  '材质：把纸张、笔触和纹理换成另一种质感，构图不动',
  '角色细节：调整表情、小动作或配饰细节，保持每格位置和朝向不变',
  '装饰：增加少量呼应主题的装饰纹样和前后景层次，不新增分格',
  '光线：改变光源方向和冷暖氛围，保持文字区和主体分配不变',
]

function coverVariationHint(index: number): string {
  return COVER_VARIATION_HINTS[index % COVER_VARIATION_HINTS.length] ?? ''
}

export function surfaceVariationHint(index: number): string {
  return PAGE_SURFACE_HINTS[index % PAGE_SURFACE_HINTS.length] ?? ''
}

/** 旧草稿的计划里可能还残留话题标签/栏目行，生成和校对前统一剔除。 */
export function drawableImageLines(lines: string[]): string[] {
  return lines.filter((line) => line.trim() && !isNoiseCoverLine(line))
}

/** 拼单张图的生图提示词：画风 + 画面 + 要绘制的文字 + 署名。 */
export function buildLinkImagePrompt(
  source: LinkSource,
  plan: LinkImagePlan,
  config: GenerationConfig,
  language: LinkImageLanguage = 'zh',
  title?: string,
  authorTerms: string[] = [],
  variant: 'page' | 'cover' = 'page',
  referenceUsed = config.useReference,
  overrides?: LinkPromptOverrides,
): string {
  const lines = drawableImageLines(stripAuthorLines(plan.textLines, source.author, authorTerms))
  const quoted = lines.map((line) => `「${line}」`).join('\n')
  const english = language === 'en'
  const topic = overrides?.topic?.trim() || title?.trim() || source.title || (english ? 'illustrated note' : '生活科普')
  const illustration = overrides?.illustration?.trim() || plan.illustration
  const styleNote = overrides?.styleNote !== undefined ? overrides.styleNote.trim() : config.styleNote.trim()
  const signature = config.signature.trim()
  const signatureKey = signature.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()
  // 署名本身允许出现，其余账号和署名都进负面约束。
  const banned = authorTerms
    .map((term) => term.trim())
    .filter((term) => term && term.replace(/^@/, '').replace(/\s+/g, '').toLowerCase() !== signatureKey)
  const bannedLine =
    banned.length > 0 ? `不要出现这些账号或署名：${banned.map((term) => `「${term}」`).join('、')}。` : ''
  const signatureLine = signature
    ? `署名：画面右下角固定绘制「${signature}」，字号小于正文，颜色低调；除这一行外不要出现任何账号、水印、logo、二维码。`
    : '署名：不要绘制任何账号、作者署名、水印、logo、二维码。'
  const cover = variant === 'cover'
  const structureLock = cover ? '' : formatStructureLock(plan.structure)
  const hasStructure = Boolean(structureLock)
  return [
    english
      ? `竖版英文图文笔记${cover ? '封面' : '内容页'}，发布规格 ${XHS_PUBLISH_SPEC.aspectRatio}（${XHS_PUBLISH_SPEC.outputWidth}x${XHS_PUBLISH_SPEC.outputHeight}），主题：${topic}。`
      : `竖版中文图文笔记${cover ? '封面' : '内容页'}，发布规格 ${XHS_PUBLISH_SPEC.aspectRatio}（${XHS_PUBLISH_SPEC.outputWidth}x${XHS_PUBLISH_SPEC.outputHeight}），主题：${topic}。`,
    `画面按 ${XHS_PUBLISH_SPEC.aspectRatio} 安全区构图：主体与文字不要贴边，顶部和底部预留可裁切余量，最终会裁切为 ${XHS_PUBLISH_SPEC.outputWidth}x${XHS_PUBLISH_SPEC.outputHeight}。`,
    styleNote ? `画风：${styleNote}。` : `画风：${DEFAULT_LINK_STYLE_NOTE}。`,
    '画风一致性：严格遵循上面的画风描述统一所有画面的线条、上色、材质和笔触，不要混入其他画风或自行改成常见绘本/水彩风格，除非画风明确要求。',
    `画面：${illustration ? illustration.replace(/[。.]$/, '') : '根据下方文字内容绘制相关场景'}。`,
    cover
      ? '封面要求：保留原封面的 3-6 个核心主体，但必须重新组织画面——更换构图、镜头视角、场景背景、配色和装饰元素；主体 3-6 个，排布有层次，不要只画一个，也不能复刻原封面的版式或分镜。'
      : '',
    structureLock,
    `画面上必须出现的文字共 ${lines.length} 行，逐行如下，每一行都必须出现且与给定内容完全一致：`,
    quoted || '（本页无文字，只绘制插画）',
    `文字规则：`,
    english ? '- 全部使用英文，字形清晰完整。' : '- 全部使用简体中文，字形清晰完整。',
    cover
      ? `- 上面列出的 ${lines.length} 行文字必须全部画出，一行都不能少；按从上到下排成 ${lines.length} 行：第 1 行主标题最大，第 2 行副标题/系列次之，其余行（条数/期数）最小；单行过长时缩小字号，不要换行挤掉后面的行。`
      : hasStructure
        ? `- 上面列出的 ${lines.length} 行文字必须全部画出，一行都不能少；严格按版式结构锁指定的分格和文字位置排布，不要移动文字区、不要改变阅读顺序。`
        : `- 上面列出的 ${lines.length} 行文字必须全部画出，一行都不能少；按给定顺序从上到下各占一行，第一行字号稍大，其余各行字号一致；单行过长时缩小字号，不要换行或合并。`,
    '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写，不要把相邻两行合并成一行。',
    '- 字体与配色要和插画风格统一：优先使用有设计感的手写体、圆体或柔和宋体标题字，不要生硬的默认纯黑粗黑体。',
    '- 文字颜色从画面配色里取深棕、墨绿、深蓝或炭灰等协调深色，副标题和角标用同色系较浅色；避免纯黑，保持足够对比度，可加轻微描边、底纹或小色块让文字融进画面，不要厚重投影。',
    cover
      ? '- 画面里只允许出现上面列出的文字和指定署名，禁止额外页眉、页脚、顶部栏目条、集数条、话题标签（#）、边框文字或装饰小字。'
      : '- 画面里只允许出现上面列出的文字和指定署名，禁止额外标签、图示小字或装饰文字。',
    cover
      ? '- 插画内不要写任何字：瓶身/包装/屏幕/报纸/招牌/图示标注/编号/漂浮数字都用图形、颜色或图标表达，只有上面列出的标题行和署名可以有文字。'
      : '',
    '负面约束：不要出现引号、水印、logo、二维码、账号名、标签、图示标注、额外说明文字。',
    bannedLine,
    signatureLine,
    referenceUsed
      ? cover
        ? '参考图只用于识别主体/角色外观和主题信息；必须重新设计构图、镜头、场景、背景、配色和装饰，不能照抄参考图的版式、分镜或背景，不能画成原图的换色版；参考图上原有的文字、标签、标注、栏目条、署名和水印一律忽略，只画上面指定的文字行。'
        : '参考图只用于识别主体外观、每格主体分配和版式骨架；必须严格保持版式结构锁里的分格数量、分割方式、文字区和阅读顺序，只在每格内部重绘背景、配色、道具、装饰、材质和角色表情；不能改变结构，也不能画成原图的换色版；参考图上的文字、标签、栏目条、署名和水印一律忽略，只画上面指定的文字行。'
      : '',
    referenceUsed
      ? '重要：参考图上可能带有页眉、顶部栏目条、集数条、话题标签（以 # 开头）或其他多余文字，这些都必须删除，绝不能保留到新图里；新图里只能出现上面列出的文字行和指定署名。'
      : '',
    cover
      ? `构图变化方向：${coverVariationHint(plan.index)}；画面必须与参考图明显不同，禁止描摹或简单换色。`
      : `表面变化方向：${surfaceVariationHint(plan.index)}；保持结构锁和文字位置不变，只重绘画面细节。`,
    cover
      ? '版式：顶部标题区、中部插画区、右下角署名；留足安全边距，文字与插画分区，不要遮挡主体。'
      : hasStructure
        ? '版式：严格按版式结构锁执行，文字区和插画区不要互相侵占。'
        : '版式：文字清晰可读，与插画分区排布，不要遮挡主体。',
  ]
    .filter(Boolean)
    .join('\n')
}
