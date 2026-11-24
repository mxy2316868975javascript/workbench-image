import type { BuiltinTemplate, GenParams, TemplateField } from '../types'
/* ---------------- vane 玩法合集（VaneAi888/vane-gpt-image-skills） ---------------- */

const VANE_STYLES = [
  'Q版萌系', '真人实拍风', '像素风', '日漫二次元', '3D立体风', '手绘涂鸦风',
  '扁平矢量风', '极简线稿风', '毛绒布偶风', '拼贴剪纸风', '国风水墨风', '复古漫画风',
]

const VANE_THEMES = ['工作中', 'AI 搭子', '情绪现场', '鼓励搭子', '摸鱼日常', '节日限定', '自定义场景']

/** 电影海报 36 版式（编号 → 名称 + 核心构图描述，来自 vane-cinematic-poster 版式库） */
const POSTER_LAYOUTS: Record<string, { name: string; desc: string }> = {
  '01': { name: '中央英雄', desc: '人物完整或半身居中，占画面约 2/3；片名横跨下方，信息在底部' },
  '02': { name: '超近景面孔', desc: '面部裁切至几乎充满画面；片名置于下部平静区域，信息贴底' },
  '03': { name: '背影望远', desc: '人物缩小放在下三分之一，朝向远方景观；片名置于天空或上方留白，信息贴底' },
  '04': { name: '侧脸与留白', desc: '大侧脸靠左或右边缘，朝画面内部；片名和文案置于另一侧留白' },
  '05': { name: '双人对峙', desc: '两人分居左右，面向中线；片名放两人之间或底部，信息贴底' },
  '06': { name: '上下双肖像', desc: '两人头像分别占上下半幅，通过边界或过渡衔接；片名压在接缝，信息在最下方' },
  '07': { name: '中心人物环绕配角', desc: '主角居中最大，其余人物以不同尺度围绕；片名横跨底部，信息贴底' },
  '08': { name: '人物切片并列', desc: '画面切为 3-5 条纵向画幅，各条一个人物或局部；片名横跨切片下缘' },
  '09': { name: '人物俯视构图', desc: '俯拍人物置于画面中心或下方，周围地面形成图案；片名沿上部或下部边缘排' },
  '10': { name: '巨型片名压画', desc: '片名占画面高度的一半以上，主体嵌在字前或字后；信息底部' },
  '11': { name: '纵向文字轴', desc: '片名竖排贴近一侧，另一侧保留人物或场景；信息与文字轴对齐' },
  '12': { name: '顶部大字与下方场景', desc: '上三分之一到二分之一为片名，下方为一幅完整场景；信息贴底' },
  '13': { name: '中心文字与四周留白', desc: '片名居中，极小主体或符号位于其上或下；大量空白，信息贴近边缘' },
  '14': { name: '字中有画', desc: '以片名字形作为窗口，字内部显示人物或场景；背景简洁，信息底部' },
  '15': { name: '阶梯式片名', desc: '片名字词分多行逐级错位，产生对角节奏；主体占文字空出的角落' },
  '16': { name: '片名遮挡人物', desc: '人物为全幅主视觉，片名横向置于人物胸部或腰部之前形成明确前后关系；信息底部；避免覆盖眼睛' },
  '17': { name: '细长压缩字带', desc: '片名以高窄字占据画面纵向中央或顶部横带，周围安排主体细节；信息贴边' },
  '18': { name: '重复字纹', desc: '片名或一句短语多次重复形成背景纹理，其中一次突出；主体居中或偏侧，信息底部' },
  '19': { name: '地平线三分法', desc: '地平线位于上或下三分线，人物是小比例点；片名置于大块天空或地面，信息贴底' },
  '20': { name: '建筑框景', desc: '用门、窗、走廊等边框围住主体；片名置于框外边缘或框内低对比区' },
  '21': { name: '强透视消失点', desc: '道路、隧道或建筑线条指向深处主体；片名放上方或下方，不挡消失点' },
  '22': { name: '巨物与微小人物', desc: '巨型建筑、生物或天体占主要画幅，人物位于下缘；片名在上方或底部；用尺度建立故事' },
  '23': { name: '前景剪影窗口', desc: '前景人物或物体轮廓形成深色框架，中间留出明亮场景；片名在下方暗部' },
  '24': { name: '俯瞰地图式', desc: '从正上方展示城市、房间或地形，人物很小；片名与街道或空间网格对齐' },
  '25': { name: '上下空间分界', desc: '画面以水面、地面或云层分为上下两界，分别展示两种状态；片名沿分界线或底部排布' },
  '26': { name: '画中画嵌套', desc: '大场景中嵌入一张有明确边界的照片、屏幕或小画面；片名与嵌套框对齐' },
  '27': { name: '对角线动势', desc: '主要建筑、车辆或人物运动沿对角线横穿画幅；片名置于对角线两侧较安静的区域' },
  '28': { name: '单一物件静物', desc: '具有故事意义的物品居中或略偏心，背景纯净；片名置于物件上方或下方，信息贴底' },
  '29': { name: '剪影双重曝光', desc: '人物轮廓内部承载另一场景，两者清晰可辨；片名在轮廓外的留白处' },
  '30': { name: '撕裂揭示', desc: '画面被纸张或画面撕口分开，裂口露出第二层故事；片名靠近撕裂区域但不遮住关键内容' },
  '31': { name: '碎片拼贴', desc: '照片、纹理和文字碎片围绕中心焦点组合；片名占一块完整清晰区域；限制碎片数量' },
  '32': { name: '镜像倒影', desc: '主体与水面、镜面或玻璃中的倒影形成上下或左右呼应，倒影可暗示反差；片名放在分界附近或底部' },
  '33': { name: '负空间隐喻', desc: '两个实体或一片剪影之间的空白构成第二个可辨认符号；片名置于空白之外；缩略图仍须看懂主要形状' },
  '34': { name: '圆形视觉容器', desc: '圆形或椭圆窗口装入主体，画面其余部分留白；片名沿圆下方水平排列或沿边缘排列' },
  '35': { name: '网格档案墙', desc: '按规则网格排列照片、证据、人物或物件，某一格突出；片名置于网格上方或下方' },
  '36': { name: '色块几何分区', desc: '两至三个大色块将画面清楚划分，人物或物件与色块边界互动；片名放在对比清楚的色块中' },
}

const POSTER_LAYOUT_OPTIONS = Object.entries(POSTER_LAYOUTS).map(([no, l]) => ({
  value: no,
  label: `${no} ${l.name}`,
}))

/** 红包封面 36 风格（来自 wechat-red-packet-cover 风格目录） */
const REDPACKET_STYLES = [
  '红金木版锦鲤', '青花瓷仙鹤', '写意水墨山水', '民俗剪纸骏马', '锦绣牡丹', '新艺术荷花',
  '红金日出丝绸', '工笔梅花鸟', '民俗猛虎', '蜡笔招财猫', '黏土兔子', '水彩小龙',
  '扁平橘子角色', '毛毡舞狮', '手绘小狗', '像素灯笼城', '拼贴熊猫', '毛绒小熊',
  '孟菲斯几何', '港风霓虹夜景', '包豪斯几何', '全息金属丝带', '复古花朵图案', '极简折纸',
  '像素赛博城市', '黑白橙粗野主义', '玻璃橘子', '印象派花田', '雪山摄影', '胶片静物',
  '夜色灯笼插画', '蓝晒植物', '樱花水彩', '星座图谱', '沙丘红日', '花鸟马赛克',
]

const VANE_MODE_OPTIONS = [
  { value: 'sticker', label: '多画风动态表情包' },
  { value: 'poster', label: '电影级海报（36 版式）' },
  { value: 'book', label: '书页里的电影' },
  { value: 'pet', label: '宠物新年写真' },
  { value: 'redpacket', label: '微信红包封面' },
]

function vaneFields(values: Record<string, string>): TemplateField[] {
  const mode = values.mode ?? VANE_MODE_OPTIONS[0].value
  if (mode === 'sticker') {
    return [
      { key: 'character', label: '角色 / 人物名', type: 'text', placeholder: '例：韦恩 / 我家橘猫；留空则用「这个角色」' },
      { key: 'style', label: '画风', type: 'select', options: VANE_STYLES },
      { key: 'theme', label: '主题', type: 'select', options: VANE_THEMES },
      { key: 'scene', label: '动作与短句', type: 'textarea', required: true, placeholder: '例：举着咖啡杯伸懒腰，配文「先歇一下」' },
    ]
  }
  if (mode === 'poster') {
    return [
      { key: 'title', label: '片名（原样保留）', type: 'text', required: true, placeholder: '例：归途' },
      { key: 'genre', label: '类型与情绪', type: 'text', placeholder: '例：悬疑 / 冷峻压抑' },
      { key: 'story', label: '一句话故事', type: 'textarea', placeholder: '例：一家人在春节前重逢的旅程' },
      { key: 'layout', label: '版式（36 选 1，未指定则按内容推荐）', type: 'select', options: POSTER_LAYOUT_OPTIONS },
      { key: 'lang', label: '海报文字语言', type: 'select', options: ['中文', '英文'] },
      { key: 'info', label: '演职员 / 日期等信息（可选）', type: 'textarea', placeholder: '没有就留空，将使用占位排版' },
    ]
  }
  if (mode === 'book') {
    return [
      { key: 'book', label: '书名与作者', type: 'text', required: true, placeholder: '例：《小王子》，圣埃克苏佩里' },
      { key: 'focus', label: '要表现的人物 / 段落 / 主题', type: 'textarea', required: true, placeholder: '例：小王子与玫瑰的关系' },
      { key: 'spoiler', label: '剧透处理', type: 'select', options: ['避免剧透', '可以剧透'] },
      { key: 'metaphor', label: '视觉隐喻方向（可选）', type: 'text', placeholder: '例：星球与玫瑰的悬浮构图' },
    ]
  }
  if (mode === 'pet') {
    return [
      { key: 'pet', label: '宠物特征描述', type: 'textarea', required: true, placeholder: '例：橘猫，白色爪子，绿色眼睛，微胖' },
      { key: 'studio', label: '影棚背景', type: 'select', options: ['中国红影棚', '黑金影棚', '纯白影棚', '多样姿势'] },
      { key: 'props', label: '节庆道具 / 生肖元素', type: 'text', placeholder: '例：灯笼、红包、福字' },
    ]
  }
  return [
    { key: 'subject', label: '主题与主体描述', type: 'textarea', required: true, placeholder: '例：我的橘猫戴着虎头帽，圆润可爱' },
    { key: 'style', label: '风格（36 选 1）', type: 'select', options: REDPACKET_STYLES },
    { key: 'text', label: '画中祝福文字', type: 'select', options: ['不加字（默认）', '加祝福文字'] },
    { key: 'greeting', label: '祝福文字内容', type: 'text', placeholder: '例：恭喜发财，大吉大利' },
  ]
}

const VANE_NOTES: Record<string, string> = {
  sticker: '表情包需要参考图：填入后请在面板添加照片或角色参考图。本工作台产出表情包静态原画（1024×1024），GIF 动图合成不在工作台范围。',
  poster: '片名等文字会原样保留，不编造发行信息与获奖内容；生成文字不准确时可先生成无字底图再后期排版。竖版 2:3（1024×1536）。',
  book: '画面基于书籍创意演绎，非官方改编海报；按剧透设置控制画面依据，公开使用前请核对书籍相关权利。竖版 2:3（1024×1536）。',
  pet: '需要参考图：填入后请添加宠物面部清晰的正面照片；九宫格预览与 GIF 合成不在工作台范围，产出单张独立写真（1024×1024）。',
  redpacket: '输出 1024×1536（上下留白适配 3:4 安全区）；微信上传需 957×1278 JPEG，后期居中裁剪即可。默认不加画中文字，头像/按钮/红包下摆不会画进原图。',
}

function buildVane(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const mode = values.mode ?? 'sticker'
  if (mode === 'sticker') {
    const character = values.character?.trim() || '这个角色'
    const style = values.style ?? 'Q版萌系'
    const theme = values.theme ?? '自定义场景'
    const scene = values.scene?.trim() || '自然活泼的日常动作与表情'
    const prompt = [
      `表情包静态原画：以参考图中的「${character}」为原型，绘制一张「${style}」画风的聊天表情包。`,
      `主题：${theme}。画面内容：${scene}。`,
      '要求：保持参考图中人物的脸部、发型、服装等识别特征，不套用统一模板脸；人物完整不出框，动作在手机小尺寸下一眼可辨。',
      '图内文字：把短句用清晰的中文手写体气泡呈现，字大且易读。',
      '构图：方形 1024x1024，角色居中，背景纯色或透明，无水印、无多余装饰。',
    ].join('\n')
    return { prompt, params: { size: '1024x1024' } }
  }
  if (mode === 'poster') {
    const title = values.title?.trim() || '未命名影片'
    const no = values.layout ?? '01'
    const layout = POSTER_LAYOUTS[no] ?? POSTER_LAYOUTS['01']
    const genre = values.genre?.trim() || '剧情'
    const story = values.story?.trim() || ''
    const lang = values.lang ?? '中文'
    const info = values.info?.trim()
    const storyLine = story ? `故事一句话梗概：${story}。` : ''
    const infoLine = info
      ? `信息区文字（原样保留）：${info}。`
      : `信息区：使用占位排版（演职员 / 日期占位文字），不编造真实发行信息、获奖桂冠或评分。`
    const prompt = [
      `电影海报：为${genre}题材的影片《${title}》设计一张竖版海报。`,
      storyLine,
      `版式（${no} ${layout.name}）：${layout.desc}。`,
      `片名「${title}」使用清晰的${lang === '中文' ? '中文字体（宋体 / 黑体 / 书法体按题材选择，不默认书法体）' : 'English typography'}，位置与层级符合所选版式；${infoLine}`,
      `配色与光影服务影片情绪；负空间充足，主次关系明确；人物 / 物件不被重要文字遮挡，边缘裁切合理。`,
      `画幅：竖版 2:3（1024x1536）。`,
      `洁癖约束：文字内容准确、缩略图中片名易读；没有参考依据就不添加额外元素。`,
    ].filter(Boolean).join('\n')
    return { prompt, params: { size: '1024x1536' } }
  }
  if (mode === 'book') {
    const book = values.book?.trim() || '一本书'
    const focus = values.focus?.trim() || '书中最核心的人物与主题'
    const spoiler = values.spoiler === '可以剧透'
    const metaphor = values.metaphor?.trim()
    const metaphorLine = metaphor ? `视觉隐喻方向：${metaphor}。` : ''
    const spoilerLine = spoiler
      ? '剧透处理：可以揭示关键情节。'
      : '剧透处理：避免剧透，画面只呈现人物、场景与意象层面的想象，不揭示结局；并在说明中交代画面依据。'
    const prompt = [
      `书页里的电影：如果《${book}》有一张电影海报，它会是什么样子？`,
      `要表现的内容：${focus}。`,
      spoilerLine,
      metaphorLine,
      '要求：电影感构图与光影，把阅读想象转成可执行的视觉画面；区分「原书内容」与「视觉隐喻」两部分；核对书名与作者文字准确。',
      '画幅：竖版 2:3（1024x1536）电影海报构图。',
    ].filter(Boolean).join('\n')
    return { prompt, params: { size: '1024x1536' } }
  }
  if (mode === 'pet') {
    const pet = values.pet?.trim() || '参考图中的宠物'
    const studio = values.studio ?? '中国红影棚'
    const props = values.props?.trim() || '红色节庆道具与福字点缀'
    const studioLine =
      studio === '中国红影棚' ? '中国红纯色影棚背景，暖调节庆灯光'
      : studio === '黑金影棚' ? '黑金色调影棚背景，轮廓光勾勒宠物'
      : studio === '纯白影棚' ? '纯白影棚背景，柔和均匀布光'
      : '一组不同姿势与景别的构图（特写 / 半身 / 全身交替）'
    const prompt = [
      `宠物新年写真：以参考图中的宠物为原型（${pet}），拍摄一张${studioLine}的新年主题写真。`,
      `节庆元素：${props}。`,
      '要求：严格保持参考图中宠物的可辨识特征（毛色、花纹、五官比例），不美化成别的宠物；姿态自然，主体完整不被裁切。',
      '构图：方形 1024x1024，宠物为绝对主体，背景干净。',
    ].join('\n')
    return { prompt, params: { size: '1024x1024' } }
  }
  const subject = values.subject?.trim() || '参考图中的主体'
  const style = values.style ?? '红金木版锦鲤'
  const withText = values.text === '加祝福文字'
  const greeting = values.greeting?.trim() || '恭喜发财，大吉大利'
  const textLine = withText
    ? `画中祝福文字：「${greeting}」，位置避开主体与上部头像区，字大易读。`
    : '不加画中文字（默认），祝福语由微信界面的昵称 / 祝福语位展示。'
  const prompt = [
    `微信红包封面原图：以「${style}」风格绘制一张 3:4 竖版封面，主体：${subject}。`,
    '构图要求：上部保留头像与昵称展示空间，下部保留按钮区域，关键主体放在中部安全区不被遮挡；不要把微信头像、按钮、红包下摆画进原图。',
    textLine,
    '风格质感：按所选风格统一色彩、材质与装饰元素，画面完整精致。',
    '画幅：竖版 1024x1536（3:4 安全区构图，后期可居中裁剪到 957x1278 上传）。',
  ].join('\n')
  return { prompt, params: { size: '1024x1536' } }
}

export const VANE_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-vane',
  name: 'vane 玩法合集（表情包 / 海报 / 书影 / 宠物 / 红包封面）',
  description:
    '来自 VaneAi888/vane-gpt-image-skills 合集：5 种玩法动态切换——多画风表情包、电影级海报（36 版式）、书页里的电影、宠物新年写真、微信红包封面（36 风格），按各技能规则产出中文生图 Prompt',
  builtin: true,
  note: (values) => VANE_NOTES[values.mode ?? 'sticker'] ?? '',
  fields: vaneFields,
  build: buildVane,
}


