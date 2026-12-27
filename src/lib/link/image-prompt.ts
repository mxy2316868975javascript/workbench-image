/** 链接拆解单张生图提示词：画风 + 画面 + 要绘制的文字 + 署名。纯逻辑，便于单测。 */
import { stripAuthorLines } from './author-filter.ts'
import { isNoiseCoverLine } from './cover-brief.ts'
import { buildCoverStylePrompt } from './cover-style.ts'
import {
  formatStructureLock,
  isCardStructure,
  isQuoteCardCoverStructure,
  isQuoteCardStructure,
  QUOTE_COVER_SINGLE_LAYOUT,
} from './page-structure.ts'
import type { LinkPromptOverrides } from './policy-retry.ts'
import { XHS_PUBLISH_SPEC } from './publish-spec.ts'
import { DEFAULT_LINK_STYLE_NOTE, isVintageScienceStyle } from './style-presets.ts'
import type { GenerationConfig, LinkImagePlan, LinkSource } from './types'

const PANEL_SCENE_PREFIX = /^(?:(?:上格|下格|整页|上方|下方)\s*[:：]\s*)+/u

function cleanPanelScene(content: string): string {
  return content
    .trim()
    .replace(PANEL_SCENE_PREFIX, '')
    .replace(/[。．.]+$/u, '')
}

function sceneChecklist(content: string): string[] {
  const body = cleanPanelScene(content)
  if (!body) return []
  const sectorPrefix = /^(?:画面(?:中|下|上|左|右)?部?|顶部|底部|左侧|右侧|四周|前景|中景|背景|画面上方|画面下方)\s*/u
  const ignored = /^(?:留白|空白|背景|构图|安全边距)$/u
  return [
    ...new Set(
      body
        .split(/[，,；;。、]/u)
        .flatMap((part) => part.split(/(?:和|与|及)/u))
        .map((part) => part.trim().replace(sectorPrefix, ''))
        .filter((part) => part && !ignored.test(part)),
    ),
  ]
}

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

const ELEMENT_RICHNESS_RULES = [
  '- 元素丰富度：每格画面至少包含 1-2 个主景主体及动作/互动、3-5 个关键道具、2-4 个无文字环境装饰或背景细节，形成前景/中景/背景三层，主体轮廓清晰、遮挡关系明确。',
  '- 元素补充：在完整保留画面描述和必画元素的前提下，可补充与主题/场景一致的无文字小道具、植物、家具、工具、纹理或光影；不得替换、省略已有主体和必画元素，不得让装饰抢占主体或形成杂乱堆砌。',
  '- 禁止只画单个主体、半身特写、大面积空白背景或纯色背景；元素围绕主体形成叙事，大小和位置有主次层次。',
  '- 所有补充元素必须避开顶部标题区、文字行、四周安全边距和底部留白，不得新增任何文字、数字、标签、标注、logo、署名或水印。',
]

const COVER_VISUAL_RICHNESS_RULES = [
  '- 封面主视觉：保留并重组原封面主题的 3-6 个核心主体，每个主体有明确动作/表情/互动；配置 3-5 个主题道具、2-4 个环境或装饰元素，形成前中后景三层。',
  '- 封面必须采用粗黑闭合轮廓线的手绘扁平风格，平涂暖色块配少量简洁阴影；围绕主题安排多人物、多生活/职业场景与前景放大的相关道具拼贴，元素丰富但主次清楚，不要极简纯色背景或大面积留白。',
  '- 封面禁止只画一个主体、纯色背景或复刻原封面构图；主体和道具全部位于标题区下方，顶部保持干净标题区。',
]

function sceneChecklistLine(items: string[]): string {
  return items.map((item, index) => `（${index + 1}）${item}`).join('')
}

export function surfaceVariationHint(index: number): string {
  return PAGE_SURFACE_HINTS[index % PAGE_SURFACE_HINTS.length] ?? ''
}

/** 旧草稿的计划里可能还残留话题标签/栏目行，生成和校对前统一剔除。 */
export function drawableImageLines(lines: string[], options: { preserveFirst?: boolean } = {}): string[] {
  return lines.filter(
    (line, index) => line.trim() && ((options.preserveFirst && index === 0) || !isNoiseCoverLine(line)),
  )
}

function cleanLine(line: string, source: LinkSource, authorTerms: string[]): string {
  return stripAuthorLines([line], source.author, authorTerms).join('').trim()
}

function referenceLines(input: {
  cover: boolean
  card: boolean
  referenceUsed: boolean
  referenceCount: number
}): string[] {
  if (!input.referenceUsed) return []
  const count = Math.max(1, input.referenceCount)
  const mapping =
    input.card && count >= 2
      ? '参考图说明：第 1 张参考图对应上格来源，第 2 张参考图对应下格来源；只参考主体外观、动作和关键道具，不要照抄原图文字、水印或版式。'
      : input.cover && input.referenceCount >= 1
        ? '参考图只用于识别主体/角色外观和主题信息；必须重新设计构图、镜头、场景、背景、配色和装饰，不能照抄参考图的版式、分镜或背景，不能画成原图的换色版；参考图上原有的文字、标签、标注、栏目条、署名和水印一律忽略，只画上面指定的文字行。'
        : '参考图只用于识别主体外观、每格主体分配和版式骨架；必须严格保持版式结构锁里的分格数量、分割方式、文字区和阅读顺序，只在每格内部重绘背景、配色、道具、装饰、材质和角色表情；不能改变结构，也不能画成原图的换色版；参考图上的文字、标签、栏目条、署名和水印一律忽略，只画上面指定的文字行。'
  return [
    mapping,
    '重要：参考图上可能带有页眉、顶部栏目条、集数条、话题标签（以 # 开头）或其他多余文字，这些都必须删除，绝不能保留到新图里；新图里只能出现上面列出的文字行，不要出现署名、水印或额外文字。',
  ]
}

function quoteReferenceLines(input: {
  cover: boolean
  referenceUsed: boolean
  referenceCount: number
  single: boolean
}): string[] {
  if (!input.referenceUsed) return []
  const mapping = input.single
    ? '参考图只用于识别本页主体、角色外观、服饰和关键道具；必须按金句卡模板重新设计构图、镜头、场景和配色，不能照抄参考图版式、边框、原图文字、署名或水印。'
    : input.referenceCount >= 2
      ? '参考图说明：第 1 张参考图对应上格来源，第 2 张参考图对应下格来源；只参考主体外观、动作和关键道具，必须按金句卡模板重绘，不能照抄原图版式、边框、文字、署名或水印。'
      : '参考图只用于识别各格主体外观、服饰和关键道具；必须按金句卡模板重新设计构图，不能照抄参考图版式、边框、文字、署名或水印。'
  return [
    mapping,
    '重要：参考图上的页眉、顶部栏目条、集数条、话题标签、署名或水印一律删除，绝不能保留到新图；新图只能出现上面指定的文字行。',
  ]
}

/** 拼单张图的生图提示词：画风 + 画面 + 要绘制的文字 + 署名。 */
export function buildLinkImagePrompt(
  source: LinkSource,
  plan: LinkImagePlan,
  config: GenerationConfig,
  title?: string,
  authorTerms: string[] = [],
  variant: 'page' | 'cover' = 'page',
  referenceUsed = config.useReference,
  overrides?: LinkPromptOverrides,
  referenceCount = referenceUsed ? 1 : 0,
): string {
  const cover = variant === 'cover'
  const drawableLines = drawableImageLines(stripAuthorLines(plan.textLines, source.author, authorTerms), {
    preserveFirst: cover,
  })
  // 旧版兜底封面链路只绘制主标题，不再绘制系列/期数等附加行。
  const cleanedLines = cover ? drawableLines.slice(0, 1) : drawableLines
  const quoted = cleanedLines.map((line) => `「${line}」`).join('\n')
  const coverTitleLine = cover
    ? cleanedLines[0]?.trim() || plan.textLines.find((line) => line.trim())?.trim() || ''
    : ''
  const topic =
    overrides?.topic?.trim() || title?.trim() || coverTitleLine || (cover ? '生活科普' : source.title || '生活科普')
  const illustration = overrides?.illustration?.trim() || plan.illustration
  const styleNote = overrides?.styleNote !== undefined ? overrides.styleNote.trim() : config.styleNote.trim()
  const signature = config.signature.trim().slice(0, 40)
  // 配置署名也进入负面约束：模型不画署名；内容页由程序统一叠加落款，封面不叠加落款。
  const banned = [
    ...new Set([...authorTerms, ...(signature ? [signature] : [])].map((term) => term.trim()).filter(Boolean)),
  ]
  const bannedLine =
    banned.length > 0 ? `不要出现这些账号或署名：${banned.map((term) => `「${term}」`).join('、')}。` : ''
  const signatureLine = cover
    ? signature
      ? '署名：封面不显示任何署名、账号名、作者名、水印、logo 或二维码；不要自行绘制署名，封面也不会叠加落款。'
      : '署名：封面不显示任何署名、账号名、作者名、水印、logo 或二维码，画面中不要出现。'
    : signature
      ? '署名：不要自行绘制任何署名、账号名、作者名、水印、logo 或二维码；指定署名由后期统一叠加，画面中不要出现。'
      : '署名：不要绘制任何署名、账号名、作者名、水印、logo 或二维码。'
  const quoteCard = !cover && isQuoteCardStructure(plan.structure)
  const quoteCover = cover && isQuoteCardCoverStructure(plan.structure)
  const contentCard = !cover && isCardStructure(plan.structure)
  const card = !cover && !quoteCard && isCardStructure(plan.structure)
  const coverTwoPanel = cover && plan.structure?.layout === '封面上下双格'
  const baseHeader = `竖版中文图文笔记${cover ? '封面' : contentCard ? '内容卡片' : '内容页'}，成图发布规格 ${XHS_PUBLISH_SPEC.aspectRatio}（${XHS_PUBLISH_SPEC.outputWidth}x${XHS_PUBLISH_SPEC.outputHeight}），主题：${topic}。`
  const safeArea = `构图画布为竖版 ${XHS_PUBLISH_SPEC.aspectRatio}（${XHS_PUBLISH_SPEC.requestSize}）；后期会完整适配到 ${XHS_PUBLISH_SPEC.outputWidth}x${XHS_PUBLISH_SPEC.outputHeight}（${XHS_PUBLISH_SPEC.aspectRatio}），不裁切内容。文字和主体不要贴边，四周预留约 4% 安全边距${cover ? '；封面底部不预留落款带或额外空白，插画可延伸到底部基础安全边距内，不要贴边或被裁切。' : '，底部预留约 5% 落款带，不要在该带放置文字、人物或关键图案。'}`
  const quoteSafeArea = cover
    ? `实际生成画布为竖版 3:4（${XHS_PUBLISH_SPEC.requestSize}），与发布规格 ${XHS_PUBLISH_SPEC.outputWidth}x${XHS_PUBLISH_SPEC.outputHeight}（${XHS_PUBLISH_SPEC.aspectRatio}）同比例；画面会铺满到每个圆角面板，封面不预留底部落款带或额外底部空白，面板插画可延伸至底部基础安全边距；不会裁切标题文字。第一行标题顶端必须距整张画布顶部至少 12% 高度，上下双格的下格标题不能贴近中缝、须留在下格顶部安全区；左右不要留空白边。每格插画区里的桌面、容器和所有关键道具必须完整露出，位于插画区中部偏上，可延伸至面板底部附近，但距面板底边保留约 4% 基础安全边距，严禁贴底边或被底边裁切。`
    : `实际生成画布为竖版 3:4（${XHS_PUBLISH_SPEC.requestSize}），与发布规格 ${XHS_PUBLISH_SPEC.outputWidth}x${XHS_PUBLISH_SPEC.outputHeight}（${XHS_PUBLISH_SPEC.aspectRatio}）同比例；画面会铺满到每个圆角面板并在底部叠加落款带，不会裁切标题文字。第一行标题顶端必须距整张画布顶部至少 12% 高度，上下双格的下格标题不能贴近中缝、须留在下格顶部安全区；左右不要留空白边。每格插画区里的桌面、容器和所有关键道具必须完整露出，位于插画区中部偏上，距离各自面板底边至少留出约 12% 高度的空白，严禁把桌面或关键道具放在画面最底部、紧贴底边或被底边裁切。`
  const styleLine = cover
    ? `画风：${buildCoverStylePrompt(styleNote)}`
    : styleNote
      ? `画风：${styleNote}。`
      : `画风：${DEFAULT_LINK_STYLE_NOTE}。`
  const styleConsistencyLine =
    '画风一致性：严格遵循上面的画风描述统一所有画面的线条、上色、材质和笔触，不要混入其他画风或自行改成常见绘本/水彩风格，除非画风明确要求；画风描述只限制线条、配色、材质与笔触，不得据此减少画面主体或省略画面描述中的关键人物、动作和道具。'
  const vintageScience = isVintageScienceStyle(styleNote)
  const titleStyleText =
    '清晰端庄的毛笔楷书/行楷题字风格，笔画粗黑饱满、结构完整端正、起收笔清楚，避免夸张飞白、枯笔、断笔、草书连笔、粘连和重影，字字清晰可辨'
  const coverTitleStyleText =
    '厚重醒目的毛笔书法/行楷题字风格，笔画粗壮饱满、有笔锋粗细变化，结构完整、字字清晰可辨，避免夸张枯笔、断笔、粘连、重影和难以辨认的草书连笔'
  const coverTitleColorRule =
    '主标题以浓墨黑为主，关键词或数字可用朱红/暖红强调，黑红比例由主题自由决定，不强制全黑也不强制固定变色位置，不要厚重投影。'
  // 内容页与封面、默认画风与复古画风共用同一套暖米白纸底，纸色由后期程序统一叠加
  const surfaceText =
    '统一暖米白纸底（轻微暖调、极淡纸纹），标题区与插画区使用同一种纸底颜色，不要出现纯白块或另一套旧纸底色'
  const titleZoneSurface = '暖米白纸底（仅极淡纸纹，与插画区同色）'
  const illustrationArea = vintageScience
    ? '手绘线稿 + 彩铅/淡彩平涂的复古科普插画区'
    : cover
      ? '粗黑闭合轮廓线的扁平手绘暖色密集拼贴插画区'
      : '水彩/手绘插画区'
  const cardTemplate = `金句卡模板（全篇必须统一）：${surfaceText}；每个面板顶部是${titleStyleText}大标题；所有标题文字统一使用同一种墨黑色，不要红色、暗红、棕色、蓝色或任何彩色高亮，不做关键词变色强调；标题区只允许${titleZoneSurface}和标题文字，禁止任何人物、身体局部、头发、服饰、道具、植物、云层、纹理或装饰进入标题区，也禁止遮挡标题笔画，标题文字层始终在最上层；标题区下方是${illustrationArea}；不要自行绘制外框、圆角边框、装饰角饰、分隔线或底部落款带，这些由后期程序统一叠加。颜色限制只针对标题文字，插画中的红辣椒、红色衣物、晚霞等物体按画面描述正常使用原本颜色。`
  const coverTemplate = `金句卡模板（全篇必须统一）：${surfaceText}；顶部是${coverTitleStyleText}大标题，${coverTitleColorRule}标题区只允许${titleZoneSurface}和标题文字，禁止任何人物、身体局部、头发、服饰、道具、植物、云层、纹理或装饰进入标题区，也禁止遮挡标题笔画，标题文字层始终在最上层；标题区下方是${illustrationArea}；不要自行绘制外框、圆角边框、装饰角饰或分隔线，这些由后期程序统一叠加；封面不显示任何落款或署名。`
  const vintageStyleRules = vintageScience
    ? [
        '- 复古科普元素规则：使用清晰深色手绘墨线/钢笔线稿（粗黑闭合轮廓线、线宽均匀，每个主体和道具都要有明确外轮廓），彩铅与淡彩平涂，轻量排线/颗粒阴影，复古低饱和暖色调（米黄、赭石、灰绿、砖红、藏蓝）；主体与 2-4 个与主题一致的无文字小道具/环境装饰成组拼贴成科普小剧场，元素丰富但主次清楚、轮廓清晰；禁止写实动物毛发、厚重体积光、柔和模糊渐变、水彩晕染糊边、写实照片、3D、厚重油画、现代扁平矢量、高饱和霓虹色或杂乱背景。',
        '- 复古风格只改变线条、上色和元素风格，不改版式结构与纸底：保持当前单格/上下双格、标题区、插画区、统一暖米白纸底和安全边距；禁止增加额外分格、条漫小格、对话气泡、标签、图示小字或自行绘制外框/分隔线。',
      ]
    : []
  const refs = referenceLines({ cover, card, referenceUsed, referenceCount })
  const baseNegative = [
    '负面约束：不要出现引号、署名、水印、logo、二维码、账号名、标签、图示标注、额外说明文字。',
    bannedLine,
    signatureLine,
  ]
  const surfaceHint = (panelIndex: number): string => {
    const position = panelIndex === 0 ? '上格' : '下格'
    return `${position}表面变化方向：${surfaceVariationHint(plan.index + panelIndex)}；保持分格和文字位置不变，只重绘该格画面细节。`
  }

  if (quoteCard) {
    const single = plan.structure?.panelCount === 1
    const rawPanels = plan.structure?.panels ?? []
    const panels = rawPanels.map((panel, panelIndex) => {
      const lines =
        panel.textLineIndexes.length > 0
          ? panel.textLineIndexes
              .map((lineIndex) => cleanLine(plan.textLines[lineIndex] ?? '', source, authorTerms))
              .filter(Boolean)
          : []
      const panelOverride = overrides?.panelIllustrations?.[panelIndex]?.trim()
      return {
        position: panel.position || (single ? '整页' : panelIndex === 0 ? '上格' : '下格'),
        lines,
        illustration: panelOverride || panel.content?.trim() || illustration || '根据本格文字内容绘制金句卡插画',
      }
    })
    const cardLines = panels.flatMap((panel) => panel.lines)
    const fallbackLines = cardLines.length > 0 ? cardLines : cleanedLines
    const refs = quoteReferenceLines({ cover: false, referenceUsed, referenceCount, single })
    const structureLock = single
      ? '版式结构锁（必须严格保持不变）：整页单格，不做上下或左右分格；在中间有效区域内，每格顶部约 30%-35% 高度为干净标题区（只放标题文字与浅色背景），下方是整幅完整大场景插画区；标题文字位于最上层，人物头部、头发、手、服饰、道具、植物或背景都不得进入标题区或遮挡任何标题笔画；发生冲突时缩小或下移插画主体，绝不遮字；禁止在画面内绘制外框、圆角边框、装饰角饰或分隔线。'
      : '版式结构锁（必须严格保持不变）：在中间有效区域内上下双格，两格按有效区域高度上下等分（分界线在整张画面约 50% 高度），每格各占约一半；每格顶部约 30%-35% 高为干净标题区（只放标题文字与浅色背景），下方是该格插画区；两格各自独立成景，禁止合并两格、禁止跨格复用主体或背景、禁止文字跨格；标题文字位于最上层，人物头部、头发、手、服饰、道具、植物或背景都不得进入标题区或遮挡任何标题笔画；发生冲突时缩小或下移插画主体，绝不遮字；分界线上下各留出约 2% 高度的干净留白，不要把标题、人物脸部或关键道具放在分界线附近；禁止在画面内绘制外框、圆角边框、装饰角饰或分隔线。'
    return [
      baseHeader,
      quoteSafeArea,
      styleLine,
      styleConsistencyLine,
      ...vintageStyleRules,
      cardTemplate,
      `画面总览：${illustration ? illustration.replace(/[。.]$/, '') : single ? '根据本格文字绘制完整大场景' : '根据上下两格文字绘制两个独立场景'}。`,
      structureLock,
      ...panels.flatMap((panel, panelIndex) => {
        const lineCount = panel.lines.length
        const panelScene = cleanPanelScene(panel.illustration)
        const sceneItems = sceneChecklist(panel.illustration)
        return [
          `${panel.position}（第 ${panelIndex + 1} 格）画面：${panelScene}；插画只画在顶部标题区下方，人物头部、头发、手、服饰、道具和装饰不得进入标题区或遮挡标题文字。`,
          sceneItems.length > 0
            ? `${panel.position}必画场景元素（必须全部出现在该格插画区，缺一不可，禁止只画人物特写或省略关键道具）：${sceneItems.map((item, itemIndex) => `（${itemIndex + 1}）${item}`).join('')}。`
            : '',
          lineCount > 0
            ? `${panel.position}顶部大标题必须出现的文字共 ${lineCount} 行，逐行如下，必须逐字一致并按给定顺序分行排成大标题：`
            : `${panel.position}无文字，只绘制该格插画。`,
          lineCount > 0 ? panel.lines.map((line) => `「${line}」`).join('\n') : '',
        ]
      }),
      '画面内容规则：',
      ...panels.flatMap((panel) => {
        const sceneItems = sceneChecklist(panel.illustration)
        return sceneItems.length > 0
          ? [
              `- ${panel.position}插画必须完整呈现：${sceneItems.join('、')}；所有主体、动作和道具都要清楚可见，不能只画人物脸部或放大单一主体而省略环境道具。`,
            ]
          : []
      }),
      '文字规则：',
      '- 最高优先级：标题文字必须完整清晰、始终位于画面最上层；人物、头发、手、服饰、道具、植物、云层、背景纹理或装饰一律不得进入标题区或遮挡、截断、穿过任何标题笔画；发生冲突时缩小或下移插画主体，绝不能遮字。',
      '- 全部使用简体中文，字形清晰完整；每个汉字按规范简体字形逐笔写全，左右/上下/包围部件齐全，不能少点、少横、缺笔、多笔、断笔、粘连或写成形近字/残缺字；复杂字（含虫、艹、氵、鬲、莽等部件）先确认部件笔画再落笔，尤其是点、横、撇、捺不能漏画。',
      `- 上面列出的 ${fallbackLines.length} 行文字必须全部画出，一行都不能少；按各格顺序放在对应面板顶部大标题区，单行过长时缩小字号，${
        single ? '整页保持单格，不要拆出额外分格或移动标题位置' : '不要合并相邻两格、不要让文字跨格'
      }，文字与插画不得互相遮挡，优先保证标题完整清晰可读。`,
      '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写，不要把相邻两行合并成一行。',
      vintageScience
        ? '- 画面必须完整画出每格画面描述中的全部关键主体、动作和道具（例如餐桌上的盐水杯、红辣椒、勺子等），不能只画人物或省略关键道具；可在必画元素之外补充 2-4 个与主题/场景一致的无文字小道具或环境装饰，使复古科普元素更丰富，但不得替换必画主体，也不得新增任何文字、标签、图示符号。'
        : '- 画面必须完整画出每格画面描述中的全部关键主体、动作和道具（例如餐桌上的盐水杯、红辣椒、勺子等），不能只画人物或省略关键道具；可补充与主题/场景一致的无文字小道具和环境装饰，但不得替换必画主体，也不得新增任何文字、标签、图示符号。',
      `- 大标题使用${titleStyleText}；不要圆体或生硬默认字。全篇保持同一套书法字体、字号层级和标题样式，字迹清晰优先于装饰效果。`,
      '- 标题字号以成图宽度约 4%-5.5% 为上限（1080px 成图约 43-59px），标题块宽度不超过面板宽度的 85%，顶部居中排布；按行数缩小字号：单行不超过约 5.5%、两行不超过约 4.5%、三行不超过约 3.5%，确保整个标题块高度不超过面板高度的 28%（双格每格约 185px、单格约 370px），绝不能用超大字号占满上半屏，不要把字拉满整行或贴到左右边框；标题字号不得低于成图宽度的约 3.5%（1080px 成图约 38px），不能为了塞字缩到看不清；分行时不要拆开数字、量词和后面的名词（例如「十万发子弹」）。',
      single
        ? '- 单格整页：第一行标题顶端必须距整张画布顶部至少 12% 高度（1536px 高画布约 184px），绝不能从画布顶部或 4%-6% 位置开始。'
        : '- 上下双格：上格第一行标题顶端距整张画布顶部至少 12% 高度（约184px）；下格第一行标题顶端距整张画布顶部至少 54% 高度（约829px），不得进入中缝留白或面板底部。',
      '- 画面中不要出现列表编号、序号或项目符号；每格只绘制该格分配的标题文字。',
      '- 所有标题文字统一使用同一种墨黑色，不出现红色、暗红、酒红、赭红、棕色、蓝色或任何彩色高亮，不做关键词变色强调；字体层次只通过字号、位置和书法笔画浓淡体现，保证浅色底上的高对比度，不要厚重投影。颜色限制只针对标题文字，插画中的物体颜色不受限制。',
      '- 每一格只允许出现该格分配的大标题文字；禁止额外小标题、正文小字、编号、标签、图示小字、装饰文字、署名和水印。',
      '- 负面约束补充：标题文字不得被人物、头发、帽子、手部、衣服、道具、植物、云层、背景纹理或装饰遮挡、截断或穿过；人物和插画主体不得进入每格顶部标题区。',
      '- 插画复核：绘制前逐格核对必画场景元素清单；每格的所有主体、动作和道具都必须清楚可见，缺少任一主体或道具均不合格。',
      ...ELEMENT_RICHNESS_RULES,
      ...baseNegative,
      ...refs,
      `表面变化方向：${surfaceVariationHint(plan.index)}；保持分格、标题位置和文字内容不变，只重绘每格画面细节。`,
      single
        ? '版式：整页单格金句卡；顶部标题区、下方整幅插画区；留足安全边距，底部落款带不要绘制署名。'
        : '版式：上下双格金句卡，上格与下格各自独立成景；每格顶部标题区、下方插画区；留足安全边距，底部落款带不要绘制署名。',
      `每格画面最终核对（最高优先级）：${panels
        .map(
          (panel) =>
            `${panel.position}插画区必须实际出现「${cleanPanelScene(panel.illustration)}」中的所有主体、动作和道具，不能只画人物、水杯或单一特写，缺少任一主体或道具均不合格；桌面、容器和关键道具必须完整露出，不能贴底边或被裁切。`,
        )
        .join('')}`,
    ]
      .filter(Boolean)
      .join('\n')
  }

  if (quoteCover) {
    const single = plan.structure?.layout === QUOTE_COVER_SINGLE_LAYOUT
    const topLines = cleanedLines
    const visual = illustration ? illustration.replace(/[。.]$/, '') : '重新设计后的封面主视觉场景'
    const topScene = plan.structure?.panels[0]?.content?.trim() || '围绕封面标题绘制呼应的小场景'
    const visualItems = sceneChecklist(visual)
    const topItems = sceneChecklist(topScene)
    const refs = quoteReferenceLines({ cover: true, referenceUsed, referenceCount, single })
    const structureLock = single
      ? '版式结构锁（必须严格保持不变）：封面整页单格，在中间有效区域内每格顶部约 30%-35% 为干净标题区（只放标题文字与浅色背景），下方是一整幅封面主视觉插画；不分格；标题文字位于最上层，人物头部、头发、手、服饰、道具、植物或背景都不得进入标题区或遮挡任何标题笔画；发生冲突时缩小或下移插画主体，绝不遮字；禁止在画面内绘制外框、圆角边框、装饰角饰或分隔线。'
      : '版式结构锁（必须严格保持不变）：封面上下双格，两格按有效区域高度上下等分（分界线在整张画面约 50% 高度），每格各占约一半；每格顶部约 30%-35% 为干净标题区（只放标题文字与浅色背景），上格下方是呼应标题的小场景插画，下格是封面主视觉完整插画、不新增文字；禁止文字跨格；标题文字位于最上层，人物头部、头发、手、服饰、道具、植物或背景都不得进入标题区或遮挡任何标题笔画；分界线附近留约 2% 高度干净留白；禁止在画面内绘制外框、圆角边框、装饰角饰或分隔线。'
    return [
      baseHeader,
      quoteSafeArea,
      styleLine,
      styleConsistencyLine,
      ...vintageStyleRules,
      coverTemplate,
      single ? `封面主视觉：${visual}。` : `上格小场景：${topScene}。\n下格主视觉：${visual}；下格不增加未指定文字。`,
      ...(visualItems.length > 0
        ? [
            `封面主视觉必画场景元素（必须全部出现在标题区下方的主视觉插画区，缺一不可，禁止只画人物特写或省略关键道具）：${sceneChecklistLine(visualItems)}。`,
            `封面主视觉插画必须完整呈现：${visualItems.join('、')}；所有主体、动作和道具都要清楚可见，不能只画人物脸部或放大单一主体而省略环境道具。`,
          ]
        : []),
      ...(!single && topItems.length > 0
        ? [
            `上格必画场景元素（必须全部出现在上格小场景插画区，缺一不可，禁止只画人物特写或省略关键道具）：${sceneChecklistLine(topItems)}。`,
          ]
        : []),
      ...COVER_VISUAL_RICHNESS_RULES,
      ...ELEMENT_RICHNESS_RULES,
      structureLock,
      `封面顶部必须出现的文字共 ${topLines.length} 行，逐行如下，每一行都必须出现且与给定内容完全一致：`,
      quoted || '（封面无文字）',
      '文字规则：',
      '- 最高优先级：标题文字必须完整清晰、始终位于画面最上层；人物、头发、手、服饰、道具、植物、云层、背景纹理或装饰一律不得进入标题区或遮挡、截断、穿过任何标题笔画；发生冲突时缩小或下移插画主体，绝不能遮字。',
      '- 全部使用简体中文，字形清晰完整；每个汉字按规范简体字形逐笔写全，左右/上下/包围部件齐全，不能少点、少横、缺笔、多笔、断笔、粘连或写成形近字/残缺字；复杂字（含虫、艹、氵、鬲、莽等部件）先确认部件笔画再落笔，尤其是点、横、撇、捺不能漏画。',
      '- 只绘制上面列出的主标题，不再绘制系列名、期数或其他附加文字行；主标题过长时允许自然换行并适当缩小字号，字迹清晰优先。',
      '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写，不要把相邻两行合并成一行。',
      '- 画面中不要出现列表编号、序号或项目符号；封面只绘制列出的标题文字。',
      `- ${coverTitleColorRule}`,
      `- 大标题使用${coverTitleStyleText}；标题字号以画布宽度约 4%-5.5% 为上限（约 43-59px），标题块宽度不超过面板宽度的 85%，顶部居中；标题块高度不超过面板高度的 28%；标题字号不得低于画布宽度的约 3.5%（约 38px），不能为了塞字缩到看不清；全篇保持同一套字体和标题样式，字迹清晰优先于装饰效果。`,
      single
        ? '- 封面整页：第一行主标题顶端必须距整张画布顶部至少 12% 高度（1536px 高画布约 184px），绝不能贴画布顶部或在 4%-6% 位置起排。'
        : '- 封面上下双格：上格第一行标题顶端距整张画布顶部至少 12% 高度（约184px）；下格标题和其他文字不得进入中缝留白或画面最底部。',
      '- 画面里只允许出现上面列出的文字，禁止额外文字、署名、水印、页眉、页脚、标签、装饰小字。',
      '- 插画内不要写任何字：瓶身/包装/屏幕/报纸/招牌/图示标注/编号/漂浮数字都用图形、颜色或图标表达。',
      '- 负面约束补充：标题文字不得被人物、头发、帽子、手部、衣服、道具、植物、云层、背景纹理或装饰遮挡、截断或穿过；人物和插画主体不得进入每格顶部标题区。',
      '- 封面只允许出现上面列出的文字行；禁止绘制平台原标题、主题元数据、参考图原文字、集数前缀或任何未列出的第一行标题，第一行必须是指定的封面标题，不能在其上方新增任何文字行。',
      ...baseNegative,
      ...refs,
      `构图变化方向：${coverVariationHint(plan.index)}；画面必须与参考图明显不同，禁止描摹或简单换色。`,
      single
        ? '版式：整页封面金句卡；顶部标题区、下方主视觉插画；留足安全边距，封面不显示落款或署名，封面铺满底部，不留落款带或额外底部空白，保留外框基础安全边距。'
        : '版式：上下封面金句卡；上格标题区+小场景，下格主视觉；留足安全边距，封面不显示落款或署名，封面铺满底部，不留落款带或额外底部空白，保留外框基础安全边距。',
    ]
      .filter(Boolean)
      .join('\n')
  }

  if (card) {
    const rawPanels = plan.structure?.panels ?? []
    const panels = rawPanels.map((panel, panelIndex) => {
      const lines =
        panel.textLineIndexes.length > 0
          ? panel.textLineIndexes
              .map((lineIndex) => cleanLine(plan.textLines[lineIndex] ?? '', source, authorTerms))
              .filter(Boolean)
          : []
      const panelOverride = overrides?.panelIllustrations?.[panelIndex]?.trim()
      return {
        position: panel.position || (panelIndex === 0 ? '上格' : '下格'),
        lines,
        illustration: panelOverride || panel.content?.trim() || illustration || '根据下方文字内容绘制相关场景',
      }
    })
    const cardLines = panels.flatMap((panel) => panel.lines)
    const fallbackLines = cardLines.length > 0 ? cardLines : cleanedLines
    return [
      baseHeader,
      safeArea,
      styleLine,
      styleConsistencyLine,
      `画面总览：${illustration ? illustration.replace(/[。.]$/, '') : '根据下方文案绘制两格场景'}。`,
      '版式结构锁（必须严格保持不变）：内容卡片固定上下双格，上格在上、下格在下，两格等宽，中间留窄间隙；每格文字放在该格左上方的文字区，插画放在文字下方，阅读顺序先上后下；禁止合并两格、禁止移动文字区和跨格复用主体或背景。',
      ...panels.flatMap((panel, panelIndex) => {
        const lineCount = panel.lines.length
        const sceneItems = sceneChecklist(panel.illustration)
        return [
          `${panel.position}（第 ${panelIndex + 1} 格）画面：${panel.illustration.replace(/[。.]$/, '')}。`,
          ...(sceneItems.length > 0
            ? [
                `${panel.position}必画场景元素（必须全部出现在该格插画区，缺一不可，禁止只画人物特写或省略关键道具）：${sceneChecklistLine(sceneItems)}。`,
              ]
            : []),
          lineCount > 0
            ? `${panel.position}必须出现的文字共 ${lineCount} 行，逐行如下，每一行都必须出现且与给定内容完全一致：`
            : `${panel.position}无文字，只绘制该格插画。`,
          lineCount > 0 ? panel.lines.map((line) => `「${line}」`).join('\n') : '',
        ]
      }),
      '文字规则：',
      '- 全部使用简体中文，字形清晰完整；每个汉字按规范简体字形逐笔写全，左右/上下/包围部件齐全，不能少点、少横、缺笔、多笔、断笔、粘连或写成形近字/残缺字；复杂字（含虫、艹、氵、鬲、莽等部件）先确认部件笔画再落笔，尤其是点、横、撇、捺不能漏画。',
      `- 上面列出的 ${fallbackLines.length} 行文字必须全部画出，一行都不能少；按上下卡片的顺序分格排布，不要合并相邻两格，不要让任何文字跨格或遮挡主体。`,
      '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写，不要把相邻两行合并成一行。',
      '- 字体与配色要和插画风格统一：优先使用有设计感的手写体、圆体或柔和宋体标题字，不要生硬的默认纯黑粗黑体。',
      '- 文字颜色从画面配色里取深棕、墨绿、深蓝或炭灰等协调深色，其余文字和角标用同色系较浅色；避免纯黑，保持足够对比度，可加轻微描边、底纹或小色块让文字融进画面，不要厚重投影。',
      '- 画面里只允许出现上面列出的文字，禁止额外文字、署名、水印、标签、图示小字或装饰文字。',
      '画面内容规则：',
      ...panels.flatMap((panel) => {
        const sceneItems = sceneChecklist(panel.illustration)
        return sceneItems.length > 0
          ? [
              `- ${panel.position}插画必须完整呈现：${sceneItems.join('、')}；所有主体、动作和道具都要清楚可见，不能只画人物脸部或放大单一主体而省略环境道具。`,
            ]
          : []
      }),
      ...ELEMENT_RICHNESS_RULES,
      ...baseNegative,
      ...refs,
      ...panels.map((_, panelIndex) => surfaceHint(panelIndex)),
      '版式：上下双格卡片，上格与下格各自独立成景；每格顶部文字区、下方插画区；留足安全边距，右下角不要绘制署名。',
    ]
      .filter(Boolean)
      .join('\n')
  }

  if (coverTwoPanel) {
    const topLines = cleanedLines
    const visual = illustration ? illustration.replace(/[。.]$/, '') : '重新设计后的封面主视觉场景'
    const visualItems = sceneChecklist(visual)
    return [
      baseHeader,
      safeArea,
      styleLine,
      styleConsistencyLine,
      `封面主视觉：${visual}。`,
      '版式结构锁（必须严格保持不变）：封面固定上下双格，上格在上承载标题/系列/期数文字区，下格在下承载主视觉插画区；两格等宽，中间留窄间隙；上格不要把文字画进下格，下格不要额外画标题文字。',
      `上格必须出现的文字共 ${topLines.length} 行，逐行如下，每一行都必须出现且与给定内容完全一致：`,
      quoted || '（上格无文字）',
      `下格画面：${visual}；下格不增加未指定文字。`,
      ...(visualItems.length > 0
        ? [
            `下格主视觉必画场景元素（必须全部出现在下格插画区，缺一不可，禁止只画人物特写或省略关键道具）：${sceneChecklistLine(visualItems)}。`,
            `下格插画必须完整呈现：${visualItems.join('、')}；所有主体、动作和道具都要清楚可见，不能只画人物脸部或放大单一主体而省略环境道具。`,
          ]
        : []),
      ...COVER_VISUAL_RICHNESS_RULES,
      ...ELEMENT_RICHNESS_RULES,
      '文字规则：',
      '- 全部使用简体中文，字形清晰完整；每个汉字按规范简体字形逐笔写全，左右/上下/包围部件齐全，不能少点、少横、缺笔、多笔、断笔、粘连或写成形近字/残缺字；复杂字（含虫、艹、氵、鬲、莽等部件）先确认部件笔画再落笔，尤其是点、横、撇、捺不能漏画。',
      '- 只绘制上面列出的主标题，不再绘制系列名、期数或其他附加文字行；主标题过长时允许自然换行并适当缩小字号，字迹清晰优先。',
      '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写，不要把相邻两行合并成一行。',
      `- 上格主标题使用${coverTitleStyleText}，${coverTitleColorRule}`,
      '- 画面里只允许出现上面列出的文字，禁止额外文字、署名、水印、页眉、页脚、顶部栏目条、集数条、话题标签（#）、边框文字或装饰小字。',
      '- 插画内不要写任何字：瓶身/包装/屏幕/报纸/招牌/图示标注/编号/漂浮数字都用图形、颜色或图标表达。',
      ...baseNegative,
      ...refs,
      `构图变化方向：${coverVariationHint(plan.index)}；画面必须与参考图明显不同，禁止描摹或简单换色。`,
      '版式：上格文字区、下格主视觉区；留足安全边距，封面不显示落款或署名，封面铺满底部，不留落款带或额外底部空白，保留外框基础安全边距。',
    ]
      .filter(Boolean)
      .join('\n')
  }

  const structureLock = cover ? '' : formatStructureLock(plan.structure)
  const hasStructure = Boolean(structureLock)
  const visualItems = illustration ? sceneChecklist(illustration) : []
  return [
    baseHeader,
    safeArea,
    styleLine,
    styleConsistencyLine,
    `画面：${illustration ? illustration.replace(/[。.]$/, '') : '根据下方文字内容绘制相关场景'}。`,
    ...(visualItems.length > 0
      ? [
          `画面必画场景元素（必须全部出现在插画区，缺一不可，禁止只画人物特写或省略关键道具）：${sceneChecklistLine(visualItems)}。`,
          `画面插画必须完整呈现：${visualItems.join('、')}；所有主体、动作和道具都要清楚可见，不能只画人物脸部或放大单一主体而省略环境道具。`,
        ]
      : []),
    cover
      ? '封面要求：保留原封面的 3-6 个核心主体，但必须重新组织画面——更换构图、镜头视角、场景背景、配色和装饰元素；采用粗黑闭合轮廓线的扁平手绘暖色风格，安排多人物、多场景道具拼贴，主体 3-6 个、排布有层次，不要只画一个，也不能复刻原封面的版式或分镜；配置 3-5 个关键道具和 2-4 个环境装饰，形成前中后景三层。'
      : '',
    ...(cover ? COVER_VISUAL_RICHNESS_RULES : []),
    ...ELEMENT_RICHNESS_RULES,
    structureLock,
    `画面上必须出现的文字共 ${cleanedLines.length} 行，逐行如下，每一行都必须出现且与给定内容完全一致：`,
    quoted || '（本页无文字，只绘制插画）',
    `文字规则：`,
    '- 全部使用简体中文，字形清晰完整；每个汉字按规范简体字形逐笔写全，左右/上下/包围部件齐全，不能少点、少横、缺笔、多笔、断笔、粘连或写成形近字/残缺字；复杂字（含虫、艹、氵、鬲、莽等部件）先确认部件笔画再落笔，尤其是点、横、撇、捺不能漏画。',
    cover
      ? '- 只绘制上面列出的主标题，不再绘制系列名、期数或其他附加文字行；主标题过长时允许自然换行并适当缩小字号，字迹清晰优先。'
      : hasStructure
        ? `- 上面列出的 ${cleanedLines.length} 行文字必须全部画出，一行都不能少；严格按版式结构锁指定的分格和文字位置排布，不要移动文字区、不要改变阅读顺序。`
        : `- 上面列出的 ${cleanedLines.length} 行文字必须全部画出，一行都不能少；按给定顺序从上到下各占一行，第一行字号稍大，其余各行字号一致；单行过长时缩小字号，不要换行或合并。`,
    '- 每一行必须逐字匹配，不要增加、删除、替换任何字，不要改写或缩写，不要把相邻两行合并成一行。',
    cover
      ? `- 字体与配色要和插画风格统一：主标题使用${coverTitleStyleText}，${coverTitleColorRule}`
      : '- 字体与配色要和插画风格统一：优先使用有设计感的手写体、圆体或柔和宋体标题字，不要生硬的默认纯黑粗黑体。',
    cover
      ? '- 主标题以浓墨黑为主，允许关键词或数字用朱红/暖红强调；保持浅色纸底上的高对比度，不要厚重投影。'
      : '- 文字颜色从画面配色里取深棕、墨绿、深蓝或炭灰等协调深色，其余文字用同色系较浅色；避免纯黑，保持足够对比度，可加轻微描边、底纹或小色块让文字融进画面，不要厚重投影。',
    cover
      ? '- 画面里只允许出现上面列出的文字，禁止额外文字、署名、水印、页眉、页脚、顶部栏目条、集数条、话题标签（#）、边框文字或装饰小字。'
      : '- 画面里只允许出现上面列出的文字，禁止额外文字、署名、水印、标签、图示小字或装饰文字。',
    cover
      ? '- 插画内不要写任何字：瓶身/包装/屏幕/报纸/招牌/图示标注/编号/漂浮数字都用图形、颜色或图标表达，只有上面列出的标题行可以有文字。'
      : '',
    '负面约束：不要出现引号、署名、水印、logo、二维码、账号名、标签、图示标注、额外说明文字。',
    bannedLine,
    signatureLine,
    ...refs,
    cover
      ? `构图变化方向：${coverVariationHint(plan.index)}；画面必须与参考图明显不同，禁止描摹或简单换色。`
      : `表面变化方向：${surfaceVariationHint(plan.index)}；保持结构锁和文字位置不变，只重绘画面细节。`,
    cover
      ? '版式：顶部标题区、中部插画区；留足安全边距，文字与插画分区，不要遮挡主体，封面不显示落款或署名，封面铺满底部，不留落款带或额外底部空白，保留外框基础安全边距。'
      : hasStructure
        ? '版式：严格按版式结构锁执行，文字区和插画区不要互相侵占。'
        : '版式：文字清晰可读，与插画分区排布，不要遮挡主体。',
  ]
    .filter(Boolean)
    .join('\n')
}
