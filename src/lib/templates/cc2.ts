import type { BuiltinTemplate, GenParams, TemplateField } from '../types'
/* ---------------- cc2image 内容配图（izscc/cc2image） ---------------- */

const CC2_STYLE_OPTIONS = [
    { value: 'handdrawn_knowledge_card', label: '手绘知识风' },
    { value: 'oriental_editorial_illustration', label: '典籍山水风' },
    { value: 'study_note_card', label: '学习笔记风' },
    { value: 'pastel_learning_pyramid', label: '粉彩金字塔风' },
    { value: 'childlike_cultural_infographic', label: '童趣科普风' },
    { value: 'frosted_glass_editorial', label: '磨砂情绪风' },
    { value: 'translucent_object_editorial', label: '透明物件风' },
    { value: 'glassmorphism_gradient_blob', label: '玻璃气泡风' },
    { value: 'embossed_typography_poster', label: '纸雕字体风' },
    { value: 'acrylic_dimensional_type', label: '亚克力字风' },
    { value: 'dark_neon_search_ui', label: '霓虹搜索风' },
    { value: 'black_void_glowing_hands', label: '黑场肢体风' },
    { value: 'soft_neumorphism_ui', label: '柔光界面风' },
    { value: 'minimal_line_shadow_brand', label: '线性品牌风' },
    { value: 'white_mono_texture_editorial', label: '白色肌理风' },
    { value: 'minimal_architecture_portfolio', label: '建筑线稿风' },
    { value: 'minimal_healing_metaphor_comic', label: '治愈漫画风' },
    { value: 'retro_minimal_poster_illustration', label: '复古海报风' },
    { value: 'editorial_balloon_collage', label: '气球拼贴风' },
    { value: 'transparent_architectural_type', label: '透明字境风' },
    { value: 'paper_cut_profile_silhouette', label: '纸雕剪影风' },
    { value: 'torn_paper_note_minimal', label: '撕纸便签风' },
    { value: 'fluffy_soft_typography', label: '毛绒字体风' },
    { value: 'cloud_typography_cover', label: '云朵字体风' },
    { value: 'foam_bubble_typography', label: '泡沫字体风' },
    { value: 'embroidered_patch_brand', label: '刺绣徽章风' },
    { value: 'luxury_gold_typography', label: '金属奢华风' },
    { value: 'miniature_map_life_scene', label: '微缩地图风' },
    { value: 'miniature_checklist_scene', label: '微缩清单风' },
    { value: 'fabric_micro_scene_ad', label: '布料微缩风' },
    { value: 'giant_letter_lifestyle_scene', label: '巨字生活风' },
    { value: 'oriental_floral_minimal_editorial', label: '花艺留白风' },
    { value: 'zen_ink_philosophy_poster', label: '禅意水墨风' },
    { value: 'editorial_line_character', label: '编辑线稿风' },
    { value: 'editorial_object_annotation_card', label: '具象标注风' },
    { value: 'crowd_typography_scene', label: '人群造字风' },
    { value: 'semantic_material_typography', label: '语义字体风' },
    { value: 'quirky_doodle_character_flow', label: '怪诞小人风' },
    { value: 'minimal_line_art', label: '线条艺术风' },
    { value: 'isometric_modular_system', label: '轴测模块系统风' },
    { value: 'monochrome_system_editorial', label: '黑白系统风' },
    { value: 'isometric_timeline_miniature', label: '时间微缩风' },
    { value: 'real_object_doodle_composite', label: '实物涂鸦风' },
    { value: 'expressive_3d_quirky_character', label: '3D怪表情风' },
    { value: 'giant_chinese_concept_poster', label: '大字海报风' },
    { value: 'premium_product_ad_poster', label: '产品海报风' },
    { value: 'glyph_object_imagery', label: '字物意象风' },
    { value: 'editorial_line_infographic_poster', label: '竖版线稿长图风' },
    { value: 'scribble_furball_character_family', label: '毛球角色家族风' },
]

const CC2_LOGO_OPTIONS = [
    { value: 'cute_3d_plastic_icon', label: '3D 新拟物风小图标' },
    { value: 'candy_glass_3d_icon', label: '3D 糖果风格图标' },
    { value: 'airbnb_soft_miniature_icon', label: 'Airbnb 风软拟物图标' },
    { value: 'circular_2_5d_vector_icon', label: '圆形轻拟物风格图标' },
    { value: 'soft_frosted_glass_icon', label: '软糖风格图标' },
    { value: 'circular_3d_texture_icon', label: '环形 3D 质感图标' },
    { value: 'frosted_glass_ui_icon', label: '磨砂玻璃质感小图标' },
    { value: 'pastel_reward_badge_icon', label: '粉彩奖励徽章图标' },
]

/** cc2image 统一视觉锚点（来自 visual_style.md） */
const CC2_STYLE_ANCHOR =
  '整体风格像高质量中文知识博主的手绘知识图解系统：暖白纸感背景，黑灰细线手绘，低饱和浅色块，中文手写字，自然成熟，克制精致，留白充足，轻商业内容资产感。不要做成 PPT，不要课程课件，不要科技海报，不要 3D，不要可爱儿童插画，不要复杂信息图，不要密集小字，不要高饱和颜色，不要英文乱码，不要水印。'

function cc2Fields(values: Record<string, string>): TemplateField[] {
  const mode = values.cc2mode ?? 'cover'
  const base: TemplateField[] = [
    { key: 'cc2mode', label: '配图类型', type: 'select', options: [
      { value: 'cover', label: '封面图（21:9 横版）' },
      { value: 'body', label: '正文配图（16:9 横版）' },
      { value: 'logo', label: 'logo / 图标（1:1）' },
    ] },
    { key: 'topic', label: '主题 / 文章内容', type: 'textarea', required: true, placeholder: '贴入中文主题、文章、段落或知识点' },
  ]
  if (mode === 'logo') {
    return [
      ...base,
      { key: 'logoStyle', label: '图标风格', type: 'select', options: [
    { value: 'cute_3d_plastic_icon', label: '3D 新拟物风小图标' },
    { value: 'candy_glass_3d_icon', label: '3D 糖果风格图标' },
    { value: 'airbnb_soft_miniature_icon', label: 'Airbnb 风软拟物图标' },
    { value: 'circular_2_5d_vector_icon', label: '圆形轻拟物风格图标' },
    { value: 'soft_frosted_glass_icon', label: '软糖风格图标' },
    { value: 'circular_3d_texture_icon', label: '环形 3D 质感图标' },
    { value: 'frosted_glass_ui_icon', label: '磨砂玻璃质感小图标' },
    { value: 'pastel_reward_badge_icon', label: '粉彩奖励徽章图标' },
      ] },
      { key: 'logoSubject', label: '图标主体', type: 'text', placeholder: '例：一个咖啡杯图标，圆润可爱' },
    ]
  }
  const styleField: TemplateField = {
    key: 'style', label: '视觉风格（49 选 1）', type: 'select',
    options: CC2_STYLE_OPTIONS,
  }
  if (mode === 'cover') {
    return [
      ...base,
      styleField,
      { key: 'subtitle', label: '副标题（可选）', type: 'text', placeholder: '例：把复杂知识变成一张图' },
      { key: 'metaphor', label: '核心隐喻（可选）', type: 'text', placeholder: '例：把知识拆成积木块' },
      { key: 'elements', label: '画面元素（可选）', type: 'textarea', placeholder: '例：积木块、箭头、小人' },
      { key: 'figure', label: '小人与气泡（可选）', type: 'text', placeholder: '例：小人坐着思考，气泡「有启发」' },
      { key: 'conclusion', label: '底部判断句（可选）', type: 'text', placeholder: '例：知识只有被拆解才能被吸收' },
    ]
  }
  return [
    ...base,
    styleField,
    { key: 'structure', label: '图解结构', type: 'select', options: [
      '闭环机制图', '横向流程图', '分类树图', '左右对比图', '结构类比图', '风险路径图', '光谱选择图', '随附场景图',
    ] },
    { key: 'modules', label: '核心模块（2-4 个）', type: 'textarea', required: true, placeholder: '例：输入 → 加工 → 输出 → 反馈' },
    { key: 'annotation', label: '必要注释（可选）', type: 'text', placeholder: '例：每步不超过 5 个字' },
  ]
}

function buildCc2(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const mode = values.cc2mode ?? 'cover'
  const topic = values.topic?.trim() || '中文知识主题'
  const anchor = `视觉风格锚点：${CC2_STYLE_ANCHOR}`
  if (mode === 'logo') {
    const style = values.logoStyle ?? 'cute_3d_plastic_icon'
    const styleLabel = CC2_LOGO_OPTIONS.find((o) => o.value === style)?.label ?? style
    const subject = values.logoSubject?.trim() || `与「${topic}」相关的图标主体`
    const prompt = [
      `App 图标 / logo 设计：${styleLabel}。`,
      `图标主体：${subject}，与主题「${topic}」相关。`,
      '构图：1:1 正方形居中，图标主体完整清晰，背景干净。',
      anchor,
    ].join('\n')
    return { prompt, params: { size: '1024x1024' } }
  }
  const styleId = values.style ?? 'handdrawn_knowledge_card'
  const styleLabel = CC2_STYLE_OPTIONS.find((o) => o.value === styleId)?.label ?? styleId
  if (mode === 'cover') {
    const subtitle = values.subtitle?.trim()
    const metaphor = values.metaphor?.trim() || `与「${topic}」相关的核心概念隐喻`
    const elements = values.elements?.trim() || '简洁的概念图元素（模块、箭头、标签）'
    const figure = values.figure?.trim() || '小人坐着思考，气泡写着「有启发」'
    const conclusion = values.conclusion?.trim() || `「${topic}，值得被认真拆解一次」`
    const subLine = subtitle ? `标题下方写副标题：「${subtitle}」。副标题使用较小的细线手写字，清楚、自然、安静。` : ''
    const prompt = [
      `请生成一张中文知识文章封面图（横版宽幅构图，按 21:9 封面意图适配当前画幅）。`,
      `主题是「${topic}」。`,
      `视觉风格方向：${styleLabel}（在统一视觉锚点内做该风格的题材适配）。`,
      anchor,
      `采用左右结构：左侧约 45% 放主标题和副标题，右侧约 55% 放手绘概念图。`,
      `左侧用自然成熟的中文手写大字写标题：「${topic}」。标题可以分成两行或三行，其中一行背后加一块很淡的低饱和手绘笔刷色块。`,
      subLine,
      `右侧画一个简单的手绘概念图，核心隐喻是「${metaphor}」。画面元素包括「${elements}」。图解简洁，像知识隐喻，不是插画场景。图解中可以有少量中文标签，每个标签 2 到 6 个字。`,
      `右下角画一个极简抽象小人，${figure}。`,
      `底部用很轻的小字写一句判断式结论：「${conclusion}」。`,
    ].filter(Boolean).join('\n')
    return { prompt, params: { size: '1536x1024' } }
  }
  const structure = values.structure ?? '横向流程图'
  const modules = values.modules?.trim() || '输入 → 加工 → 输出'
  const annotation = values.annotation?.trim() || '注释保持极简'
  const prompt = [
    `请生成一张中文文章正文配图（横版构图，按 16:9 意图适配当前画幅），不是封面图。`,
    `主题是「${topic}」。`,
    `视觉风格方向：${styleLabel}（在统一视觉锚点内做该风格的题材适配）。`,
    anchor,
    `画面顶部居中写一个自然成熟的中文手写标题：「${topic}」，标题下方一条很轻的手绘短线。`,
    `画面中间绘制一个「${structure}」。核心模块包括：「${modules}」。模块使用低饱和浅色圆角卡片、便签、框图或标签承载，模块之间用黑灰色细线手绘箭头连接。主体图解不要过大，四周保留明显留白。`,
    `在图解旁加入少量极简短注释：「${annotation}」。注释必须短，不要生成大段正文，不要密集小字。`,
    `画面右侧或右下角画一个极简抽象小人，细线条，成人感，在思考或做记录。小人旁边有一个小气泡，写着：「有启发」。`,
    `画面底部用轻微手写小字写一句判断式结论：「拆解之后，知识才真正属于你」。`,
  ].join('\n')
  return { prompt, params: { size: '1536x1024' } }
}

export const CC2_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-cc2image',
  name: 'cc2image 内容配图（封面 / 正文 / logo）',
  description:
    '来自 izscc/cc2image 技能：中文内容交互式生图系统——49 套内容视觉风格 + 8 套图标风格，封面 21:9 / 正文 16:9 / logo 1:1 三种模式，按统一视觉锚点产出中文手绘知识图解 Prompt',
  builtin: true,
  note: (values) => {
    const mode = values.cc2mode ?? 'cover'
    if (mode === 'logo') return 'logo 模式固定 1:1 单张；8 种图标风格。'
    return '49 套内容风格共用一套「中文知识博主手绘图解」视觉锚点，风格名决定题材适配方向。封面默认 21:9、正文 16:9，本工作台按横版画幅适配；需要精确 21:9 时后期裁剪即可。'
  },
  fields: cc2Fields,
  build: buildCc2,
}

