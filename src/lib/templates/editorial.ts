import type { BuiltinTemplate, GenParams, TemplateField } from '../types'
const DOC_ILLU_STYLE_GRADIENT = `
你是一位专家级UI UX演示设计师，请生成高保真、未来科技感的16比9演示文稿幻灯片。请根据视觉平衡美学，自动在封面、网格布局或数据可视化中选择一种最完美的构图。

全局视觉语言方面，风格要无缝融合Apple Keynote的极简主义、现代SaaS产品设计和玻璃拟态风格。整体氛围需要高端、沉浸、洁净且有呼吸感。光照采用电影级体积光、柔和的光线追踪反射和环境光遮蔽。配色方案选择深邃的虚空黑或纯净的陶瓷白作为基底，并以流动的极光渐变色即霓虹紫、电光蓝、柔和珊瑚橙、青色作为背景和UI高光点缀。

关于画面内容模块，请智能整合以下元素：

1. 排版引擎采用Bento便当盒网格系统，将内容组织在模块化的圆角矩形容器中。容器材质必须是带有模糊效果的磨砂玻璃，具有精致的白色边缘和柔和的投影，并强制保留巨大的内部留白，避免拥挤。

2. 插入礼物质感的3D物体，渲染独特的高端抽象3D制品作为视觉锚点。它们的外观应像实体的昂贵礼物或收藏品，材质为抛光金属、幻彩亚克力、透明玻璃或软硅胶，形状可是悬浮胶囊、球体、盾牌、莫比乌斯环或流体波浪。

3. 字体与数据方面，使用干净的无衬线字体，建立高对比度。如果有图表，请使用发光的3D甜甜圈图、胶囊状进度条或悬浮数字，图表应看起来像发光的霓虹灯玩具。

构图逻辑参考： 如果生成封面，请在中心放置一个巨大的复杂3D玻璃物体，并覆盖粗体大字，背景有延伸的极光波浪。 如果生成内容页，请使用Bento网格布局，将3D图标放在小卡片中，文本放在大卡片中。 如果生成数据页，请使用分屏设计，左侧排版文字，右侧悬浮巨大的发光3D数据可视化图表。

渲染质量要求：虚幻引擎5渲染，8k分辨率，超细节纹理，UI设计感，UX界面，Dribbble热门趋势，设计奖获奖作品。
`

const DOC_ILLU_STYLE_TICKET = `
帮我根据下面的设计风格要求和内容要求，生成一张中文的信息图片：  
设计风格要求：  
运用3-4种不同字号创造层次感，关键词使用最大字号  
主标题字号需要比副标题和介绍大三倍以上，采用网格排版，类似高级杂志  
文字与装饰元素间保持和谐的比例关系  
确保视觉流向清晰，引导读者目光移动  
数字极简票券风设计风格  
黑白对比主导：高度对比的黑白配色方案，形成强烈视觉冲击  
票券化布局：类似登机牌、门票或电子凭证的结构设计  
几何分区明确：画面被精确划分为信息区块，井然有序  
留白艺术运用：大量有效留白提升整体通透感和优雅度  
东西方美学融合：结合中文传统排版与西方现代设计语言  
工业设计感：注册商标符号、条形码等商业元素的精致运用  
数字界面映射：模拟电子屏幕或应用界面的信息呈现方式  
文字排版风格  
中英混排对比：中英文字体混合使用，创造文化融合感  
尺寸层级分明：主标题大号处理，副文本精致小巧  
多向排列组合：包含横排、竖排、斜排等多方向文字布局  
间距精确控制：字符间距和行距经过精心计算，保持呼吸感  
符号化装饰：括号、下划线、箭头融入文字设计  
衬线与非衬线混搭：不同字体家族交替使用，增强层次感  
时间信息格式化：日期标注采用统一格式，搭配方向指示符  
视觉元素风格  
功能性指示符：各类箭头、星号作为视觉引导和强调  
UI元素借鉴："CHECK IN"、"@"等数字界面元素的平面化应用  
边框与分割线：简洁线条用于区隔不同信息区域  
简约图形符号：最小化的设计符号传达核心信息  
手写风点缀：如"Romantic"的手写体为机械排版增添人文温度  
方向性视觉流动：通过元素排布创造从左到右、从上到下的阅读节奏  
负空间利用：将空白区域视为积极设计元素的一部分  
文本信息：
`

const DOC_ILLU_STYLE_VECTOR = `
帮我基于这个风格要求和内容生成 PPT：

视觉风格与美术指导 (Visual Style & Art Direction)

插画风格： 扁平化矢量插画（Flat Vector Illustration）。必须包含清晰、统一粗细的黑色轮廓线（Monoline/Stroke）。色彩填涂需简洁，仅使用少量阴影，严禁使用渐变色或3D渲染效果。
构图形式： 横向全景式构图（Panoramic），占据版面顶部 1/3 的空间。
线条风格 (Line Work)： 必须使用统一粗细的黑色单线描边（Monoline/Uniform Stroke）。所有物体（建筑、植物、云朵）都必须有封闭的黑色轮廓，类似填色书的线稿风格。线条末端圆润，避免尖锐的棱角。
几何化处理 (Geometric Simplification)： 将复杂的物体简化为基本几何形状。例如，树木简化为棒棒糖形状或三角形，建筑物简化为简单的矩形块面，窗户简化为整齐的小方格网格。不要追求写实细节，要追求“玩具模型”般的可爱感。
空间与透视： 采用平视或稍微俯视的 2.5D 视角（类似等轴测，但更自由）。通过图层的前后遮挡来表现纵深，不要使用大气透视（即远景不要变模糊或变淡），所有图层清晰度一致。
装饰元素： 在空白处添加装饰性的几何元素，如放射状的线条（代表阳光或能量）、药丸形状的云朵、或者是简单的小圆点和星星，以平衡画面的视觉密度。
配色方案： 复古且柔和的色调。
背景： 米色/奶油色（Cream/Off-white）纸张纹理感底色。
强调色： 珊瑚红、薄荷绿、芥末黄、赭石色（Burnt Orange）和岩石蓝。
字体排版：
主标题： 巨大的、加粗的复古衬线体（Retro Serif），体现权威感与优雅感。
副标题： 位于矩形色块内的全大写无衬线体。
正文： 清晰易读的几何感无衬线体。

需要生成 PPT 的内容：
`


function docIlluFields(_values: Record<string, string>): TemplateField[] {
  const fields: TemplateField[] = [
    { key: 'title', label: '配图主题 / 标题', type: 'text', required: true, placeholder: '例：AI 编程工具概念演化：从 Rules 到 Skills' },
    { key: 'points', label: '内容要点（每行一条）', type: 'textarea', required: true, placeholder: '例：\n早期模型幻觉问题与 rules 文件的作用\n静态上下文 vs 动态上下文\nSkills 统一动态上下文' },
    { key: 'style', label: '视觉风格', type: 'select', options: [
      { value: 'gradient-glass', label: '渐变玻璃卡片（Keynote 极简 + 玻璃拟态）' },
      { value: 'ticket', label: '数字极简票券（黑白对比登机牌结构）' },
      { value: 'vector-illustration', label: '扁平矢量插画（复古柔和全景）' },
    ] },
    { key: 'ratio', label: '画幅比例', type: 'select', options: [
      { value: '16:9', label: '16:9 横屏（演示 / 横幅）' },
      { value: '3:4', label: '3:4 竖屏（社媒 / 海报）' },
    ] },
    { key: 'coverMode', label: '图片模式', type: 'select', options: [
      { value: 'content', label: '内容配图（聚焦单一主题）' },
      { value: 'cover', label: '封面图（概括全文核心信息）' },
    ] },
  ]
  return fields
}

function buildDocIllu(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const style = values.style ?? 'gradient-glass'
  const ratio = values.ratio === '3:4' ? '3:4' : '16:9'
  const coverMode = values.coverMode === 'cover'
  const title = values.title?.trim() || '未命名主题'
  const points = (values.points ?? '')
    .split('\n')
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)
  const pointList = points.map((p) => `- ${p}`).join('\n')

  const body = style === 'gradient-glass' ? DOC_ILLU_STYLE_GRADIENT : style === 'ticket' ? DOC_ILLU_STYLE_TICKET : DOC_ILLU_STYLE_VECTOR

  const contentBlock = [
    '',
    '—— 配图内容 ——',
    `主题 / 标题：「${title}」`,
    '内容要点：',
    pointList,
    `图片模式：${coverMode ? '封面图——概括全文核心信息，作为系列配图的引导' : '内容配图——聚焦单一主题，信息密度适中'}`,
    `画幅比例：${ratio === '3:4' ? '3:4 竖屏（社媒 / 海报），输出竖版构图' : '16:9 横屏（演示 / 横幅），输出横版构图'}`,
  ].join('\n')

  const prompt = `${body}\n${contentBlock}`
  return { prompt, params: { size: ratio === '3:4' ? '1024x1536' : '1536x1024' } }
}

export const DOC_ILLU_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-doc-illustrator',
  name: '文档配图（三风格 / 双比例）',
  description:
    '来自 op7418/Document-illustrator-skill（歸藏）：文档内容归纳成系列配图——渐变玻璃卡片（Keynote 极简 + 玻璃拟态 + 3D 锚点物）、数字极简票券（黑白对比登机牌结构）、扁平矢量插画（复古柔和全景）三种风格，16:9 / 3:4 双比例，支持封面图模式',
  builtin: true,
  note: '原技能面向 Nano Banana Pro / Gemini，Prompt 为通用中文图片指令，可直接用于本工作台的生图模型。每次产出一张配图：做整套系列配图时，按主题逐张填入要点（也可贴入文档段落让要点覆盖内容）。16:9 输出 1536×1024、3:4 输出 1024×1536（近似原比例档位）。',
  fields: docIlluFields,
  build: buildDocIllu,
}


const PAPER_COMIC_BASE = `
# 论文方法图解 — 基础规范

## 图片规格

- 竖版 2:3 比例
- 高清，所有标注文字清晰可读
- 背景颜色按具体风格要求
- 生成前必须确认用户选择了生成范围和张数；不要生成未确认的额外页面

## 构图原则

### 信息层次
1. **标题**：页面顶部，简短说明本页主题（如"方法总览""核心机制：注意力计算"）
2. **主体**：视觉图解占页面75%-85%面积
3. **标注**：关键节点旁的文字解释，简洁精确

### 视觉流向
- 明确的方向性（左→右，或上→下，或中心向外扩散）
- 用箭头、线条、数字序号引导阅读顺序
- 不要出现"不知道该看哪"的混乱布局

### 重点强调
- 本页的核心创新点用**强调色**标记（边框加粗/填充色/高亮区域）
- 非关键辅助信息用浅色处理，不抢焦点

### 信息密度
- 机制图不能只画大标题和几个孤立模块；必须包含足够的内部步骤、局部放大或小例子
- 如果画面空白超过约25%，优先补充：关键公式短标注、输入/输出维度、矩阵小格、token示例、before/after对比、注意力热力图
- 如果一页无法清楚容纳所有信息，拆成多页，不要牺牲可读性
- 封面图允许更概念化；细节图必须优先解释“怎么做”

---

## 文字标注规范

### 标注内容
- 每个方框/节点旁标注名称（如"Embedding""Self-Attention""FFN"）
- 关键数据维度（如"d=512""n=12 heads"）
- 重要的数学关系用简短文字（如"Q×K^T""÷√dk"），不用完整LaTeX公式

### 标注位置
- 紧贴所标注的对象
- 不遮挡关键视觉元素
- 多个标注不重叠

### 标注语言
- 专业术语保留英文（如"Transformer""Attention""Embedding"）
- 解释性文字用中文
- 标注文字精简——能用3个字不用10个字

---

## 颜色使用

### 限制原则
- 主色+强调色，不超过3种颜色
- 不用渐变色、不用过饱和色
- 颜色用于区分，不用于装饰
- sketchnote 风格使用明亮浅米白/奶油白背景；禁止旧纸、暗角、污渍、黄褐色复古调

### 颜色含义
- 深色/粗线 = 核心路径/关键结构
- 浅色/细线 = 辅助信息/上下文
- 强调色 = 本页要你记住的那一个点

---

## 每页必含

- [ ] 页面顶部标题
- [ ] 清晰且占画面主体的核心视觉元素（流程图/结构图/对比图）
- [ ] 关键节点的文字标注
- [ ] 方向性引导（箭头/数字/线条）
- [ ] 本页唯一的核心强调点（用颜色/大小突出）
- [ ] 对机制细节页，至少包含一个局部放大、小例子、维度说明或关键公式短标注

## 每页禁止

- [ ] 不要出现任何代码块
- [ ] 不要照片级写实渲染
- [ ] 不要3D立体效果
- [ ] 文字标注不要连成一段话（每个标注独立、简短）
- [ ] 不要画"装饰性"元素（和内容无关的图案、花纹）
- [ ] 不要大面积空白
- [ ] sketchnote 不要画成旧羊皮纸、泛黄档案或复古日记
`

const PAPER_COMIC_SKETCHNOTE = `
# sketchnote — 温暖手抄报科研笔记风

像一张被精心整理过的研究手抄报：明亮、温暖、清爽，但仍然专业。

## 氛围

- 温暖、个人化、有思考的温度
- 清爽明亮，像课堂讲义/研究手抄报，而不是复古旧纸
- 不像机器生成的冷冰冰配图
- 让人想凑近看细节，像是在读一页认真整理过的方法笔记

## 视觉规范

### 底色
- 明亮浅米白或奶油白（建议 #FFF8EA / #FAF4E6 / #FFFDF7）
- 纸面干净，可以有极轻微纸感，但不能有明显纹理
- 不要牛皮纸、旧羊皮纸、暗角、污渍、黄褐色边缘、泛黄旧照片感
- 整体观感应是“温暖干净”，不是“老旧复古”

### 线条
- 黑色手绘风格线条，有自然的笔触粗细变化
- 不是完美的矢量直线——允许轻微的不规则，但不能潦草
- 粗线 = 核心结构，细线 = 辅助连接

### 文字
- 手写体风格（英文选sketch/casual字体，中文保持可读但略带手写感）
- 标注文字整洁，不能太潦草影响可读性
- 标题字体比标注字稍大、稍粗

### 强调
- 强调色：深蓝（#2C5F8A）、珊瑚红（#D85C4A）、橄榄绿（#5C6B4F）、柔和黄色（#F3D36B）
- 强调方法：手绘虚线边框、淡彩填充、马克笔下划线、局部放大圈
- 不要大面积重色块，保持轻快、清晰、手抄报感

### 信息密度
- 主体机制图应占画面 75%-85%，不要只有标题和稀疏模块
- 如果留白过多，优先补充：局部放大框、一步一步的小例子、输入/输出维度、关键公式短标注、before/after 对比
- 一张图只讲一个主机制，但要把这个机制讲透
- 封面图可以更概念化；机制细节图必须有足够可读细节

### 理解锚点（克制使用）
- 小箭头（手绘三角箭头）
- 小圈/小点标注
- 重要结论旁可以有一个星号或下划线
- 简化小图标：放大镜、便签、灯泡、括号圈注、手绘警示线
- 抽象小比喻：例如“注意力聚光灯”“信息路由”“记忆桥”，但必须服务机制解释
- 右下角手写页码

## 注意
- 不要真实的纸张纹理照片（太乱了）
- 保持在"手绘的精致"和"手绘的随意"之间的平衡
- 整洁但不冷，温暖但不乱
- 不要变成剧情漫画，不要画人物对话框抢走论文机制
- 不要把 sketchnote 画成旧日记、羊皮纸、藏宝图或泛黄档案

`

const PAPER_COMIC_FIGURE = `
# paper-figure — 论文框架图风

像一张重新设计过的顶会论文 Figure：专业、清楚、信息密度高，但比原论文图更适合传播。

## 氛围

- 像 NeurIPS / ICLR / Nature / Science 论文中的方法总览图
- 不是蓝图、不是海报、不是漫画
- 目标是让读者在30秒内理解论文核心方法

## 视觉规范

### 画布
- 白底或极浅灰底
- README 首屏优先横版 16:9 或 4:3
- 机制拆解图可用竖版 2:3

### 图元
- 干净的矢量感模块：圆角矩形、矩阵小格、token序列、分组框、编号步骤
- 箭头精确、方向明确，主路径比辅助路径更粗
- 允许使用小型热力图、曲线、结果缩略图、模块堆叠、对比路径

### 文字
- 无衬线字体，像论文图中的短标签
- 标注必须短：模块名、变量名、关键操作、1行解释
- 语言遵循用户确认：中文 / English / 双语

### 色彩
- 黑/深灰为主
- 只使用1-2个强调色，例如蓝+橙、青+紫
- 强调色用于核心贡献、关键路径或对比，不做装饰

## 生成原则

- 可以参考论文原始框架图的概念，但必须重新组织信息，不能复刻原图
- 概述图要覆盖输入、核心模块、输出和关键贡献
- 细节图要把一个机制拆清楚，不要把所有东西塞进一页
- 结果图只放最有说服力的一条结果，不做完整实验表格

## 禁止

- 不要蓝底白线工程图纸风
- 不要3D渲染
- 不要用大段文字解释
- 不要复制论文原图布局
- 不要做成PPT封面或营销海报

`


function paperComicFields(_values: Record<string, string>): TemplateField[] {
  return [
    { key: 'paperTitle', label: '论文标题', type: 'text', required: true, placeholder: '例：Attention Is All You Need' },
    { key: 'pageTopic', label: '本页主题', type: 'text', required: true, placeholder: '例：方法总览 / 核心机制：注意力计算 / 实验对比' },
    { key: 'method', label: '方法与机制描述', type: 'textarea', required: true, placeholder: '要图解的步骤、模块关系、关键公式与维度（例：输入 Embedding → Self-Attention（Q×K^T ÷ √dk，12 heads）→ FFN → 残差连接）' },
    { key: 'scope', label: '生成范围', type: 'select', options: [
      { value: 'overview', label: '方法总览' },
      { value: 'mechanism', label: '核心机制细节' },
      { value: 'experiment', label: '实验对比' },
      { value: 'innovation', label: '关键创新点' },
      { value: 'cover', label: '封面（概念化）' },
    ] },
    { key: 'style', label: '视觉风格', type: 'select', options: [
      { value: 'sketchnote', label: 'sketchnote 温暖手抄报' },
      { value: 'paper-figure', label: 'paper-figure 论文框架图' },
    ] },
    { key: 'lang', label: '标注语言', type: 'select', options: [
      { value: 'zh', label: '中文（术语保留英文）' },
      { value: 'en', label: 'English' },
      { value: 'bilingual', label: '双语' },
    ] },
    { key: 'ratio', label: '画幅比例', type: 'select', options: [
      { value: '2:3', label: '竖版 2:3（机制拆解默认）' },
      { value: '16:9', label: '横版 16:9（README 首屏）' },
      { value: '4:3', label: '4:3' },
    ] },
  ]
}

function buildPaperComic(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const paperTitle = values.paperTitle?.trim() || '一篇论文'
  const pageTopic = values.pageTopic?.trim() || '方法总览'
  const method = values.method?.trim() || '待补充的方法描述'
  const scope = values.scope ?? 'overview'
  const style = values.style ?? 'sketchnote'
  const lang = values.lang ?? 'zh'
  const ratio = values.ratio ?? '2:3'

  // 基础规范（构图 / 标注 / 颜色 / 必含与禁止清单）两种风格共用，视觉风格段单独切换

  const scopeLine: Record<string, string> = {
    overview: '生成范围：方法总览——讲清整篇论文的方法框架与流程。',
    mechanism: '生成范围：核心机制细节——把本页机制讲透，含局部放大、维度说明与关键公式短标注。',
    experiment: '生成范围：实验对比——用可视化对比实验结果。',
    innovation: '生成范围：关键创新点——突出论文最核心的贡献。',
    cover: '生成范围：封面——概念化呈现论文主题，允许更概念化。',
  }
  const langLine =
    lang === 'zh' ? '标注语言：专业术语保留英文（如 Transformer、Attention、Embedding），解释性文字用中文。'
    : lang === 'en' ? '标注语言：English labels and annotations only.'
    : '标注语言：双语——术语英文、解释中文。'

  const paperLine = `论文：「${paperTitle}」。本页主题：${pageTopic}。`
  const methodLine = `方法与机制描述（图解内容依据）：${method}`

  const prompt = [
    PAPER_COMIC_BASE,
    '',
    `=== 视觉风格 ===`,
    style === 'paper-figure' ? PAPER_COMIC_FIGURE : PAPER_COMIC_SKETCHNOTE,
    '',
    `=== 本页内容 ===`,
    paperLine,
    methodLine,
    scopeLine[scope] ?? '',
    langLine,
    `画幅比例：${ratio}。`,
  ].filter(Boolean).join('\n')

  return { prompt, params: { size: ratio === '2:3' ? '1024x1536' : '1536x1024' } }
}

export const PAPER_COMIC_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-paper-comic',
  name: '论文方法图解（paper-comic）',
  description:
    '来自 zsyggg/paper-craft-skills 的 paper-comic：论文核心方法的视觉图解——sketchnote 温暖手抄报 / paper-figure 论文框架图两种风格，竖版 2:3 与横版，含信息层次、文字标注规范与颜色限制',
  builtin: true,
  note: '一张图讲一个主机制，讲透不贪多；系列图解请按范围多次生成。基础规范（信息层次 / 文字标注 / 颜色限制 / 每页必含与禁止清单）已内置。sketchnote 明亮奶油白底（#FFF8EA），禁止旧纸复古调。',
  fields: paperComicFields,
  build: buildPaperComic,
}



/* ---------------- 小黑怪诞正文配图（helloianneo/ian-xiaohei-illustrations） ---------------- */

/** 结构类型（来自 composition-patterns.md，8 选 1） */
const XIAOHEI_STRUCTURES = [
  'Workflow（输入 → 处理 → 输出工作流）',
  '系统局部（信息来源 / 过滤器 / 数据库 / 渲染器）',
  '前后对比（混乱 vs 有序 / 手动 vs 自动）',
  '角色状态（痛点 / 卡住 / 跑起来的状态变化）',
  '概念隐喻（一个大怪物件或机器承载核心意思）',
  '方法分层（方法论框架 / 能力栈 / 内容分层）',
  '地图路线（路线图 / 迁移路径 / 决策地图）',
  '小漫画分镜（2-4 格连续小分镜）',
]

/** 风格 DNA 与 IP 定义（来自 style-dna.md / xiaohei-ip.md，逐字保留） */
const XIAOHEI_VISUAL_DNA = [
  'Pure white background. Minimalist black hand-drawn line art. Slightly wobbly pen lines. Lots of empty white space. Sparse red/orange/blue handwritten Chinese annotations. Clean absurd product-sketch feeling. No gradients, no shadows, no paper texture, no complex background, no commercial vector style, no PPT infographic look, no cute mascot poster, no children\'s illustration, no realistic UI.',
].join('\n')

const XIAOHEI_IP = '小黑, a small solid-black absurd creature with white dot eyes, tiny thin legs, blank serious expression, slightly uneven hand-drawn body shape. 小黑 must perform the core conceptual action, not decorate the scene. Make 小黑 serious, deadpan, and slightly bizarre, not cute.'

const XIAOHEI_COLOR_USE = 'Black for main line art and 小黑. Orange for main flow/path/arrows. Red only for key warnings/problems/results. Blue only for secondary notes or feedback/system state.'

const XIAOHEI_CONSTRAINTS = 'One image explains only one core structure. Keep the main subject around 40%-60% of the canvas. Preserve at least 35% blank white space. Use at most 5-8 short handwritten Chinese labels. Do not write a title in the top-left corner. Do not write the structure type on the image. Do not make it a formal diagram, course slide, or dense explainer. Do not copy prior examples or reuse known case compositions unless explicitly requested; invent a fresh visual metaphor for this specific article. It should be clear but not instructional, interesting but not childish, strange but clean.'

function buildXiaohei(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const theme = values.theme?.trim() || '文章核心观点的视觉隐喻'
  const structure = values.structure ?? '概念隐喻'
  const coreIdea = values.coreIdea?.trim() || theme
  const composition = values.composition?.trim() || `Invent a fresh, slightly absurd but plausible composition: 小黑 performing the core conceptual action, with the main objects and information flow supporting the idea.`
  const elements = values.elements?.trim() || 'minimal props that support the metaphor'
  const labels = values.labels?.trim() || '2-4 short Chinese annotation words derived from the core idea'

  const prompt = [
    'Generate one standalone 16:9 horizontal Chinese article illustration.',
    '',
    'Visual DNA:',
    XIAOHEI_VISUAL_DNA,
    '',
    'Recurring IP character required:',
    XIAOHEI_IP,
    '',
    `Theme: ${theme}`,
    `Structure type: ${structure}`,
    `Core idea: ${coreIdea}`,
    `Composition: ${composition}`,
    `Suggested elements: ${elements}`,
    `Chinese handwritten labels: ${labels}`,
    '',
    'Color use:',
    XIAOHEI_COLOR_USE,
    '',
    'Constraints:',
    XIAOHEI_CONSTRAINTS,
  ].join('\n')
  return { prompt, params: { size: '1536x1024' } }
}

export const XIAOHEI_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-xiaohei',
  name: '小黑怪诞正文配图（Ian 小黑 IP）',
  description:
    '来自 helloianneo/ian-xiaohei-illustrations：中文文章的怪诞正文配图——固定 IP 角色小黑（黑色实心、白点眼、认真做荒诞的事）+ 纯白手绘线稿 + 红橙蓝中文手写批注 + 大量留白，8 种结构类型，产出英文生图 Prompt',
  builtin: true,
  note: '固定 IP「小黑」必须参与核心动作（不是装饰）。每张只讲一个核心结构；每次从文章重新发明隐喻，不复刻旧构图。中文批注 5-8 处（每处 2-8 字）。原仓库 references/prompt-template.md 另有去标题 / 增强怪诞感的编辑提示词。',
  fields: [
    { key: 'theme', label: '文章主题 / 配图主题', type: 'text', required: true, placeholder: '例：AI 编程工具概念演化' },
    { key: 'structure', label: '结构类型', type: 'select', options: XIAOHEI_STRUCTURES },
    { key: 'coreIdea', label: '核心意思（这张图要表达什么）', type: 'textarea', required: true, placeholder: '例：上下文从静态配置进化为动态加载' },
    { key: 'composition', label: '画面构图（可选，留空则按核心意思重新发明隐喻）', type: 'textarea', placeholder: '例：小黑在一条传送带上把散落的 rules 文件压成一块动态上下文砖' },
    { key: 'elements', label: '建议元素（可选，斜杠分隔）', type: 'text', placeholder: '例：传送带 / rules 文件 / 压缩砖' },
    { key: 'labels', label: '中文手写标注词（可选，斜杠分隔，2-8 处）', type: 'text', placeholder: '例：rules / 压砖 / 上下文' },
  ],
  build: buildXiaohei,
}



/* ---------------- 极简 Zine 海报（LiamGvchi/gc-minimal-zine-poster） ---------------- */

const ZINE_LAYOUTS = [
  'center-fragment（中心碎片+环绕留白）',
  'lower-left-float（焦点在左下，上方大片空场）',
  'upper-right-block（色块或照片在右上，文字漂移）',
  'dual-panel（两个小面板相邻或叠压）',
  'irregular-cutout（撕纸或不规则形状承载图像）',
  'type-led（文字即主焦点，图像退后）',
  'dot-orbit（点、字母、线条绕一个小主体旋转）',
  'single-specimen（一个孤立物件）',
  'diagonal-notes（两三个小元素形成对角运动）',
  'edge-counterweight（偏轴焦点+远处微文字配重）',
]

const ZINE_FOCAL_FORMS = [
  'tiny faded photo（微褪色照片）',
  'clean rectangular photo crop（矩形照片裁片）',
  'torn-paper clipping（撕纸剪片）',
  'flat silhouette（平面剪影）',
  'opaque printed color block（印刷色块）',
  'old printed illustration（旧印刷插图）',
  'object specimen（物件标本）',
  'translucent geometric overlay（半透明几何叠加）',
  'abstract texture window（抽象纹理窗口）',
  'fragmented type as image（碎片文字作图）',
]

const ZINE_TYPO_MODES = [
  'fragmented floating letters（碎片漂浮字母）',
  'short phrase pressed against the image edge（短语贴边）',
  'archive microtext with date or weather（档案微文字）',
  'diagonal scattered words（对角散落词语）',
  'low-contrast gray ghost text（低对比灰色幽灵文字）',
  'headline-as-object with rough letterpress（标题即物件）',
  'text inside a color block or cutout（色块/剪片内嵌文字）',
  'almost textless with one tiny caption（几乎无文字）',
]

const ZINE_TEXTURES = [
  'xerox softness（复印柔化）',
  'risograph grain（孔版印刷颗粒）',
  'letterpress ink bleed（活版印刷墨渗）',
  'halftone degradation（半调退化）',
  'film-grain photograph（胶片颗粒照片）',
  'scan noise and paper fibers（扫描噪点+纸张纤维）',
  'aged paper mottling（旧纸斑驳）',
  'slight misregistration（轻微套印不准）',
]

const ZINE_COLORS = [
  'cobalt blue（钴蓝）', 'ultramarine（群青）', 'cyan（青色）', 'violet（紫色）',
  'magenta-pink（品红粉）', 'lemon yellow（柠檬黄）', 'pear green（梨绿）',
  'orange（橙色）', 'tomato red（番茄红）',
]

const ZINE_PAPERS = [
  'warm white（暖白）', 'ivory（象牙白）', 'light gray（浅灰）',
  'old-paper yellow（旧纸黄）', 'pale khaki（浅卡其）', 'light kraft beige（浅牛皮纸米色）',
]

const ZINE_MOODS = [
  'quiet（安静）', 'summer（夏日）', 'solitude（孤独）', 'childhood（童年）',
  'seaside（海边）', 'afternoon（午后）', 'night（夜晚）', 'memory（记忆）',
  'slight surrealism（轻微超现实）', 'minimal editorial（极简编辑）',
]

function zineFields(_values: Record<string, string>): TemplateField[] {
  return [
    { key: 'theme', label: '主题 / 内容 / 一句话', type: 'textarea', required: true, placeholder: '例：台风过境后的清晨 / 一段关于记忆与遗忘的文字' },
    { key: 'mood', label: '情绪', type: 'select', options: ZINE_MOODS },
    { key: 'metaphor', label: '核心视觉隐喻', type: 'text', required: true, placeholder: '例：一把被雨水打湿的钥匙 / 一扇半开的窗' },
    { key: 'layout', label: '布局家族', type: 'select', options: ZINE_LAYOUTS },
    { key: 'focalForm', label: '焦点元素形态', type: 'select', options: ZINE_FOCAL_FORMS },
    { key: 'color', label: '主色（唯一高饱和色）', type: 'select', options: ZINE_COLORS },
    { key: 'paper', label: '纸张色调', type: 'select', options: ZINE_PAPERS },
    { key: 'typo', label: '排版模式', type: 'select', options: ZINE_TYPO_MODES },
    { key: 'texture', label: '材质处理', type: 'select', options: ZINE_TEXTURES },
    { key: 'shortText', label: '短句 / 注释（可选）', type: 'text', placeholder: '例：remain / 潮湿的记忆 / 2026.06' },
  ]
}

function buildZine(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const theme = values.theme?.trim() || "一个安静的主题"
  const mood = values.mood ?? "quiet"
  const layout = values.layout ?? ZINE_LAYOUTS[0]
  const focalForm = values.focalForm ?? ZINE_FOCAL_FORMS[0]
  const color = values.color ?? ZINE_COLORS[0]
  const paper = values.paper ?? ZINE_PAPERS[0]
  const typo = values.typo ?? ZINE_TYPO_MODES[2]
  const texture = values.texture ?? ZINE_TEXTURES[5]
  const shortText = values.shortText?.trim() || ""
  const typoLine = shortText
    ? `Typography: ${typo} for the short phrase "${shortText}", with optional archive microtext (date or weather). Use ${color} as the sole saturated color, carried by the focal element and occupying about 1.5% of the canvas or 20% of the visual cluster. Apply ${texture} without washing out the chromatic ink.`
    : `Typography: ${typo} with no explicit phrase. Use ${color} as the sole saturated color, carried by the focal element and occupying about 1.5% of the canvas or 20% of the visual cluster. Apply ${texture} without washing out the chromatic ink.`
  const prompt = [
    `Tall vertical 3:5 paper poster, full-frame ${paper} aged paper with ${texture}, no border and no mockup. Keep 75% as open paper. Place one 15% visual cluster at center-low, comfortably away from the edges.`,
    "",
    `Layout family: ${layout}.`,
    `Translate "${theme}" into a single visual metaphor. Render it as ${focalForm} using ${texture}. Keep the event isolated and imageable; do not expand it into a full scene.`,
    "",
    typoLine,
    "",
    `Flat orthographic scanned-paper appearance, matte absorbent surface, diffuse light, low-to-medium contrast, mood: ${mood}.`,
    `Avoid: full-bleed scene, commercial headline, product ad, logo, CTA, brand campaign, glossy mockup, clean UI white, cinematic lighting, hard shadow, 3D render, neon, cyberpunk, cute cartoon, dense collage, multicolor palette, stock-photo realism.`,
  ].filter(Boolean).join("\n\n")
  return { prompt, params: { size: "1024x1536" } }
}

export const ZINE_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-zine-poster',
  name: '极简 Zine 海报（诗性纸感留白）',
  description:
    '来自 gc-minimal-zine-poster：诗性纸感留白微编辑海报——70-90% 留白 + 一个 8-25% 视觉事件 + 单一高饱和色 + 纸张纹理，日本/Korean indie zine 气质；10 种布局家族 × 10 种焦点形态 × 9 种材质处理 × 10 种情绪',
  builtin: true,
  note: '按官方 Prompt Compiler 四段式结构组装：画布+纸张+留白 → 视觉隐喻+焦点元素+材质处理 → 排版+主色+印刷缺陷 → 扫描纸面+情绪+禁忌清单。一张图只讲一个视觉事件，不展开成完整场景。反身份：避免商业广告、产品海报、logo、CTA、3D、霓虹、赛博朋克、可爱卡通。'
    + " 纸张色调与情绪可在下拉中选择，短句可选。",
  fields: zineFields,
  build: buildZine,
}


