import type { BuiltinTemplate, GenParams, TemplateField } from '../types'
/* ---------------- PPT 逐页生图（Ronnie2025/codex-ppt-skill 路径 A） ---------------- */

const PPT_LAYOUT_OPTIONS = [
  '封面（左标题区 + 沉浸式主题视觉 + 底部 Logo 区）',
  '目录（大编号 + 错落章节条）',
  '核心结论（三段结论链 / 主张堆栈）',
  '场景地图（分层地图 / 泳道 / 节点网络）',
  '证据墙（资料卡 / 趋势线 / 时间轴）',
  '风险升级（从左到右风险演进链）',
  '优先级矩阵（高/中/低热力象限）',
  '方案架构（接入层 / 控制面 / 链路 / 审计运营）',
  '能力映射（风险节点连能力模块）',
  '评测体系（题集 / 攻击 / 执行 / 指标流水线）',
  '闭环飞轮（发现 → 分析 → 优化 → 验证 → 上线）',
  '路线图（阶段化路径与能力里程碑）',
  '结束卡片（行动建议 / 验收指标 / 下一步）',
  '自定义版式（在视觉元素里描述）',
]

function buildPpt(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const topic = values.topic?.trim() || '商业汇报'
  const audience = values.audience?.trim() || '业务与决策干系人'
  const primary = values.primary?.trim() || '深蓝'
  const secondary = values.secondary?.trim() || '浅蓝'
  const accent = values.accent?.trim() || '红色仅用于强调'
  const title = values.title?.trim() || topic
  const goal = values.goal?.trim() || `让${audience}理解「${title}」的核心主张`
  const bullets = (values.points ?? '')
    .split('\n')
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 4)
  const layout = values.layout?.trim() || PPT_LAYOUT_OPTIONS[0]
  const visual = values.visual?.trim() || '与主题相关的简洁示意图元素'
  const logoNote = values.logo?.trim() || '右上角预留真实 Logo 区域'

  const globalBlock = [
    '【全局风格块】',
    `使用 16:9 横版演示文稿构图，目标 1920x1080 或更高。`,
    `汇报主题：${topic}；受众：${audience}。`,
    `使用选定配色：主色 ${primary}，辅助色 ${secondary}，强调色 ${accent}，强调色只小面积使用。`,
    '页面适合现场讲解：标题强、层级清晰、中文可读、留白充足。',
    '避免所有页面都变成同一种卡片网格，整套 PPT 要有节奏变化。',
    '不要绘制任何真实 Logo，给后处理叠加真实 Logo 留出干净区域。',
  ].join('\n')

  const bulletLines = bullets.length > 0 ? bullets.map((b) => `- ${b}`).join('\n') : '- 核心要点一\n- 核心要点二\n- 核心要点三'
  const layoutLine = `${layout}。`

  const pagePrompt = [
    `页面标题：`,
    title,
    '',
    `页面目标：`,
    goal,
    '',
    `核心文字：`,
    bulletLines,
    '',
    `版式结构：`,
    layoutLine,
    '',
    `视觉元素：`,
    visual,
    '',
    `风格提示词：`,
    `16:9 整页 PPT 图片，${primary}为主色、${secondary}为辅助色，${accent}只小面积强调，商务专业气质，干净背景，中文文字清晰，层级专业，不要像普通模板页。`,
    '',
    `Logo 规则：`,
    `${logoNote}。不要生成 Logo、伪 Logo、品牌标识、水印、二维码或印章。`,
    '',
    `负向约束：`,
    '不要水印、二维码、长 URL、伪 Logo、乱码、虚假数据、未经确认的信息、内部敏感内容、拥挤脚注、不可读小字。',
  ].join('\n')

  const prompt = `${globalBlock}\n\n${pagePrompt}`
  return { prompt, params: { size: '1536x1024' } }
}

export const PPT_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-ppt-page',
  name: 'PPT 逐页生图（toB 商业汇报）',
  description:
    '来自 Ronnie2025/codex-ppt-skill 路径 A：中文 toB 商业汇报的整页生图——全局风格块（主色/辅助色/强调色）+ 逐页提示词（页面标题/目标/核心文字/版式结构/视觉元素/Logo 规则/负向约束），13 种常用版式可选，16:9 横版',
  builtin: true,
  note: '按页生成：每页填一次「页面标题 / 页面目标 / 核心要点」，逐页填入生成。图片型 PPT 页不可在 PowerPoint 内编辑；真实 Logo、二维码、印章请后期叠加，不要交给生图。整套 PPT 的封装（PPTX/PDF/PNG）使用原仓库 scripts/package_image_deck.py。',
  fields: [
    { key: 'topic', label: '汇报主题', type: 'text', required: true, placeholder: '例：数据安全治理方案汇报' },
    { key: 'audience', label: '受众与场景', type: 'text', placeholder: '例：客户高管售前交流 / 内部复盘' },
    { key: 'primary', label: '主色', type: 'text', placeholder: '深蓝' },
    { key: 'secondary', label: '辅助色', type: 'text', placeholder: '浅蓝' },
    { key: 'accent', label: '强调色', type: 'text', placeholder: '红色仅用于强调' },
    { key: 'title', label: '本页标题', type: 'text', required: true, placeholder: '例：风险升级路径：从误答到真实环境副作用' },
    { key: 'goal', label: '页面目标', type: 'textarea', placeholder: '这一页要让受众理解什么' },
    { key: 'points', label: '核心要点', type: 'textarea', placeholder: '每行一条，2-4 条短要点' },
    { key: 'layout', label: '版式结构', type: 'select', options: PPT_LAYOUT_OPTIONS },
    { key: 'visual', label: '视觉元素', type: 'textarea', placeholder: '例：控制台、系统节点、风险告警三角、流程箭头' },
    { key: 'logo', label: 'Logo 说明', type: 'text', placeholder: '例：右上角预留真实 Logo 区域' },
  ],
  build: buildPpt,
}




/* ---------------- Gorden 图片型 PPT（GordenSun/GordenSuperPPTSkills） ---------------- */

/** 视觉框架目录（§4：内容结构 → 图表形式；全篇每页不重复） */
const GORDEN_FRAMEWORKS = [
  '房子型架构图（屋顶=愿景，立柱=支柱，地基=底座）',
  '3D 莫比乌斯环 / 无限循环符号',
  'Bento 便当盒看板（大小不一网格单元）',
  '同心圆雷达扫描图（雷达环+扇区+节点）',
  '多层 3D 架构图（3-5 层立体堆叠+数据流）',
  'DNA 双螺旋进化链（双螺旋+横档节点）',
  '双圆交织（Venn 协同效应）',
  '三环重叠 / 多重同心圆',
  '五边形 / 六边形闭环（中心核心图标）',
  '鱼骨图（Ishikawa 问题诊断）',
  '漏斗图 / 层层过滤转化',
  'SWOT 矩阵 / 四象限',
  '3D 折叠彩带箭头（线性增长）',
  '锯齿状时间轴 / 3D 折叠时间带',
  '半圆仪表盘 / 环形进度',
  '金字塔 / 堆叠层（层级优先级）',
  'Hub-Spoke 放射（中心辐射概念图）',
  '全景 Dashboard（多卡片+迷你图+雷达+柱）',
  '全栈流融合（泳道+汇流）',
]

/** 风格库（§5） */
const GORDEN_STYLES = [
  { value: 'luxury-dense', label: '豪华高密度信息图（默认）' },
  { value: 'tech-business', label: '科技商务 / 浅色信息图' },
  { value: 'minimal', label: '简洁 / 极简商务干净' },
  { value: 'cute', label: '卡通 / 可爱 / 童趣' },
  { value: 'ink', label: '水墨 / 国风 / 中式' },
  { value: 'sketch', label: '手绘 / sketch 便签' },
  { value: 'blueprint', label: '科技 / 蓝图' },
  { value: 'magazine', label: '杂志 / 编辑' },
  { value: 'dark', label: '暗黑 / 大气' },
]

/** 风格 → 视觉基调段落（§5 风格库） */
const GORDEN_STYLE_LINES: Record<string, string> = {
  'luxury-dense': '深色或品牌色底（藏青/墨绿/酒红/科技深蓝）+ 金属/玻璃质感卡片 + 霓虹或金色强调 + 大量数据模块；信息密度高、层级丰富、装饰精致',
  'tech-business': '浅色背景（白/极浅冷灰 #F4F6F9）+ 右上角极淡科技网格纹理；白色卡片（细投影、圆角）+ 彩色标题条，要点带小号徽标图标，指标特大号红字，底部满幅总结横幅；干净、专业、信息密度高',
  minimal: '大量留白，单一强调色 + 灰阶，1 个核心元素，克制装饰',
  cute: '圆润形状、明快撞色、手绘插画图标、活泼字体',
  ink: '宣纸纹理、水墨晕染、留白意境、印章红点、衬线/楷体气质',
  sketch: '手绘线条、便签/黑板质感、不规则边框',
  blueprint: '网格底纹、电路/蓝图线条、冷色调、技术感标注',
  magazine: '强对比大标题、分栏、引用框，Wired/The Verge 气质',
  dark: '深色全幅、电影感光影、强戏剧性',
}

function gordenFields(values: Record<string, string>): TemplateField[] {
  const role = values.role ?? '内容'
  const base: TemplateField[] = [
    { key: 'role', label: '本页角色', type: 'select', options: [
      { value: '封面', label: '封面' },
      { value: '内容', label: '内容页' },
      { value: '章节页', label: '章节页' },
      { value: '结尾', label: '结尾' },
    ] },
    { key: 'title', label: '页面标题（叙事化，逐字照排）', type: 'text', required: true, placeholder: '例：用量 6 个月翻倍：交付体系如何跟上' },
    { key: 'coreInfo', label: '核心信息（一句话）', type: 'text', required: true, placeholder: '例：通过三维金字塔展示从物理交付到价值实现的分层路径' },
    { key: 'framework', label: '视觉框架', type: 'select', options: GORDEN_FRAMEWORKS },
    { key: 'style', label: '风格', type: 'select', options: GORDEN_STYLES },
    { key: 'primary', label: '主色', type: 'text', placeholder: '例：#1B2A4A 或 藏青' },
    { key: 'secondary', label: '辅色', type: 'text', placeholder: '例：#C9A227 金色' },
    { key: 'accent', label: '强调色', type: 'text', placeholder: '例：#E85D2A' },
    { key: 'content', label: '详细内容（厚内容，每行一段）', type: 'textarea', required: true, placeholder: '例：现状与数据 / 方案与分工 / 成效与 ROI（全用真实数据，出图时会蒸馏成页面文字）' },
    { key: 'modules', label: '模块与页面文字（verbatim）', type: 'textarea', placeholder: '每行一个模块：子标签「..」标题「..」要点「..」「..」重点数字「..」' },
    { key: 'icons', label: '图标语义', type: 'text', placeholder: '例：增长箭头、齿轮、盾牌、灯泡（扁平商务风）' },
    { key: 'texture', label: '背景纹理', type: 'text', placeholder: '例：拓扑网格 / 光晕与流云纹 / 碳纤维' },
  ]
  if (role === '封面') {
    return base.filter((f) => f.key !== 'coreInfo').concat([
      { key: 'subTitle', label: '副标题 / 定位说明', type: 'text', placeholder: '例：面向全球客户的交付与增值服务体系' },
    ])
  }
  return base
}

function buildGorden(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const role = values.role ?? '内容'
  const title = values.title?.trim() || '未命名页面'
  const coreInfo = values.coreInfo?.trim() || `本页呈现「${title}」的核心逻辑与结果`
  const framework = values.framework ?? 'Bento 便当盒看板（大小不一网格单元）'
  const style = values.style ?? 'tech-business'
  const styleLine = GORDEN_STYLE_LINES[style] ?? GORDEN_STYLE_LINES['tech-business']
  const primary = values.primary?.trim() || '品牌主色'
  const secondary = values.secondary?.trim() || '辅色'
  const accent = values.accent?.trim() || '强调色'
  const content = values.content?.trim() || ''
  const modules = values.modules?.trim() || ''
  const icons = values.icons?.trim() || '增长箭头、齿轮、盾牌、灯泡（扁平商务风，全套同风格）'
  const texture = values.texture?.trim() || '极淡科技网格纹理'

  const contentBlock = content
    ? ['【详细内容（设计者参考 · 出图时蒸馏成页面文字，不要整段糊上）】', content].join('\n')
    : ''
  // 页面文字（逐字照排）：主标题必入；内容页带导语；封面带副标题；模块文字逐字
  const pageTextLines: string[] = [`  - 主标题：「${title}」（特大号加粗）`]
  if (role !== '封面' && coreInfo) pageTextLines.push(`  - 导语：「${coreInfo}」（关键词高亮）`)
  if (role === '封面' && values.subTitle?.trim()) pageTextLines.push(`  - 副标题：「${values.subTitle.trim()}」`)
  if (modules) pageTextLines.push('  - 模块/卡片：' + modules)
  const pageText = pageTextLines.length > 0 ? ['【页面文字（逐字照排，必须完全使用以下文字，不得改写、不得编造）】', ...pageTextLines].join('\n') : ''

  const blocks: string[] = [
    '生成一页 16:9 的图片，内容形式是 PPT 汇报图（宽屏，高分辨率）。整体按该比例构图，四周留出适度页边距，上下边缘各预留少量空白安全边（关键内容不要贴到最上/最下边缘）。',
    `【整体风格】${styleLine}。主色 ${primary} + 辅色 ${secondary} + 强调色 ${accent}（强调色小面积使用）`,
    `【本页角色】${role}`,
    `【核心信息】${coreInfo}`,
    `【视觉框架】${framework}（全篇每页选不同框架，不重复）。`,
    '【版式结构】落实复杂度清单：顶部小节标题区（编号+标题+短分割线）+ 一行导语（关键词高亮）；中部主图表 / N 列模块卡片，每个模块内含子标签横幅 + 要点列表（带图标）+ 特大号重点数字；侧栏/四角 callout 标注框；底部通栏总结横幅。',
    '【图表形式】按内容结构匹配所选视觉框架；不要在图上标注形式的名称。',
  ]
  if (pageText) blocks.push(pageText)
  blocks.push('【图标/装饰】' + icons)
  blocks.push('【微件】标签药丸 / 进度条（含%）/ 连接线 / 指示箭头 / 节点编号——按需加入提升密度')
  blocks.push('【字号层级】重点数字 > 主标题 > 模块标题 > 子标签 > 正文要点；标题约为正文 2.5–3 倍，重点数字再放大；正文不要过小到难读，单卡正文控制在 2–4 行')
  if (contentBlock) blocks.push(contentBlock)
  blocks.push(`【背景纹理】${texture}`)
  blocks.push('【约束】不要页码/logo/水印；中文标点；文字清晰可读且零拼写错误；避免大面积纯绿色；满而不乱、严格对齐；数据零编造（完全使用用户提供的数据与专名）')

  const prompt = blocks.filter((b) => b && b.trim()).join('\n\n')
  return { prompt, params: { size: '1536x1024' } }
}

export const GORDEN_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-gorden-ppt',
  name: 'Gorden 图片型 PPT（高密度信息图）',
  description:
    '来自 GordenSun/GordenSuperPPTSkills 的 GordenImagePPTGen：单页高密度豪华信息图——七段式稳定结构 + 19 种视觉框架 + 9 种风格库，页面文字逐字照排、数据零编造，产出 16:9 整页幻灯图（后续可用 GordenImage2PPTX 转可编辑 PPTX）',
  builtin: true,
  note: '铁律：①页面文字必须逐字写满真实内容，禁止占位符图；②数据零编造；③每页视觉框架不重复；④尽量避免大面积纯绿；⑤页脚干净不加页码 logo。厚内容（详细内容）出图时会蒸馏成页面文字，不要整段糊上。生成图片型 PPT 页后，可用原仓库 GordenImage2PPTX 转可编辑 PPTX。',
  fields: gordenFields,
  build: buildGorden,
}



