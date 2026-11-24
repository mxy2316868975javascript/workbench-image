import type { BuiltinTemplate, GenParams, TemplateField } from '../types'
/* ---------------- 电商执行卡（feichanggege/ecommerce-visual-copywriting-skill） ---------------- */

/** 图片任务定义（Step 4 主图任务 + 尺寸） */
const EVC_TASKS: Record<string, { label: string; job: string; size: string; rule: string }> = {
  kv1: {
    label: 'KV1 商品识别（首图）',
    job: '先认出是什么商品；购买理由放第二层，可省略',
    size: '1024x1024',
    rule: '主标题必须包含商品名 / 品类词，先完成识别再讲卖点；主体整体关系、关键形态与真实比例清楚；缩到移动端遮住副文案仍能说出商品品类',
  },
  benefit: {
    label: 'Benefit 卖点翻译',
    job: '把核心参数或功能翻译成用户收益',
    size: '1024x1024',
    rule: 'Feature → Advantage → Benefit → Evidence；把参数转成体感（数字配位置、体感或对照物）',
  },
  proof: {
    label: 'Proof 证据信任',
    job: '用真实证据建立信任',
    size: '1024x1024',
    rule: '产地、工艺、资质、检测、品牌证据只在证据账本「已确认 / 有依据」时使用；待补证改中性表达',
  },
  compare: {
    label: 'Compare 对比选择',
    job: '用客观维度降低选择成本',
    size: '1024x1024',
    rule: '基于可观察差异对比，不虚构竞品数据',
  },
  scene: {
    label: 'Scene 场景代入',
    job: '放入真实使用场景，强化代入',
    size: '1024x1024',
    rule: '真实使用场景，人物、道具服务商品识别',
  },
  spec: {
    label: 'Spec / CTA 规格决策',
    job: '规格、组合、适用条件或下一步决策信息',
    size: '1024x1536',
    rule: '规格表 / FAQ 单独排版，不堆进宣传标题区；套装澄清紧邻对应画面',
  },
}

const EVC_PLATFORMS = ['淘宝 / 天猫', '抖音小店', 'TikTok Shop', '小红书', '京东', '拼多多', '通用电商']

function countChars(s: string): number {
  // 字数含数字和标点，不含空白字符
  return s.replace(/\s/g, '').length
}

function evcFields(values: Record<string, string>): TemplateField[] {
  const fields: TemplateField[] = [
    { key: 'platform', label: '投放平台', type: 'select', options: EVC_PLATFORMS },
    { key: 'task', label: '图片任务', type: 'select', options: Object.entries(EVC_TASKS).map(([v, t]) => ({ value: v, label: t.label })) },
    { key: 'productName', label: '商品名称', type: 'text', required: true, placeholder: '例：厨房伸缩收纳架（KV1 主标题需含商品名 / 品类词）' },
    { key: 'subject', label: '画面主体描述', type: 'textarea', required: true, placeholder: '例：按原结构图展示完整架体与真实伸缩关系，继承产品配色' },
  ]
  if (values.task === 'spec') {
    fields.push({ key: 'specDetail', label: '规格 / 组合 / 适用条件', type: 'textarea', placeholder: '例：本品为单条装；承重 20kg（待补证不入稿）' })
  }
  fields.push(
    { key: 'title', label: '主标题（KV1 需含商品名，≤12 汉字）', type: 'text', required: true, placeholder: '例：厨房伸缩收纳架' },
    { key: 'subcopy', label: '副文案（每行一条，至多 2 条，每条 ≤18 汉字）', type: 'textarea', placeholder: '例：按需调节宽度' },
    { key: 'evidenceTag', label: '数字 / 证据标签（可选，须在证据账本内）', type: 'text', placeholder: '例：承重 20kg（已确认时才填）' },
    { key: 'renderMode', label: '文字渲染方式', type: 'select', options: [
      { value: 'blank', label: '留白排版（默认：预留文字区，后期叠字）' },
      { value: 'model', label: '模型出字（仅限 ≤8 字短标题，错字回退留白）' },
    ] },
    { key: 'styleLock', label: 'Style Lock（构图 / 色彩 / 光影 / 材质）', type: 'textarea', placeholder: '例：浅灰背景、柔光；商品整体第一落点；左上保留商品名区；底部预留注释区' },
    { key: 'topReasons', label: 'Top3 购买理由（FABE，可选）', type: 'textarea', placeholder: '每行一条：卖点 → 优势 → 收益 → 证据' },
    { key: 'evidenceNotes', label: '证据账本备注', type: 'textarea', placeholder: '例：承重 20kg 仅口述，待补证不入稿；平台规则待核验' },
  )
  return fields
}

function buildEvc(values: Record<string, string>): { prompt: string; params?: Partial<GenParams> } {
  const platform = values.platform ?? '通用电商'
  const taskId = values.task ?? 'kv1'
  const task = EVC_TASKS[taskId] ?? EVC_TASKS.kv1
  const productName = values.productName?.trim() || '未命名商品'
  const subject = values.subject?.trim() || productName
  const title = values.title?.trim() || productName
  const titleCount = countChars(title)
  const subLines = (values.subcopy ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 2)
  const tag = values.evidenceTag?.trim()
  const renderMode = values.renderMode === 'model' ? '模型出字' : '留白排版'
  const styleLock = values.styleLock?.trim() || '浅灰纯色背景、柔光、商品整体第一落点、左上保留商品名区、底部预留注释区'
  const taskRole = taskId === 'kv1' ? 'KV1 — Hero' : taskId.charAt(0).toUpperCase() + taskId.slice(1)

  // KV1 识别规则提示
  const kv1Rule = taskId === 'kv1' ? '商品图首张先回答「这是什么商品」：商品身份 → 识别性款式 → 至多一个辅助购买理由；主标题含商品名 / 品类词。' : ''
  const specRule = taskId === 'spec' ? '规格 / FAQ 单独排版，不堆进宣传标题区；套装与适用条件紧邻对应画面。' : ''
  const evidenceLine = values.evidenceNotes?.trim()
    ? `证据 / 平台备注：${values.evidenceNotes.trim()}`
    : '证据 / 平台备注：无待补证项'
  const tagLine = tag ? `数字 / 证据标签：「${tag}」（须已在证据账本内）` : '数字标签：无（不硬凑）'

  // 生图 Prompt（自包含：结构 / 材质 / 光线 / 构图 / Style Lock / 参考图约束 / 文字渲染方式）
  const genPrompt = [
    `电商商品图（${task.label}）· ${platform}。`,
    `商品：${productName}。画面主体：${subject}。`,
    kv1Rule,
    specRule,
    `Style Lock：${styleLock}。保持包装真实文字与 Logo 保真，不得为更好看擅自改包装结构、口味、规格或配件。`,
    `文字渲染方式：${renderMode === '留白排版' ? '留白排版——预留文字安全区（位置 / 占比 / 底色明暗），交付独立文字层后期叠字；包装已有文字与 Logo 保真' : `模型出字——主标题「${title}」用引号精确字符串、简体中文、清晰字体、按层级摆放；错字 / 漏字 / 乱码即回退留白排版`}`,
    `画幅：${task.size}。`,
    '禁止：包装变形、Logo 错误、文字乱码、结构新增、人物肢体异常、风格漂移、水印、二维码、竞品品牌元素。',
  ].filter(Boolean).join('\n')

  // 执行卡（SOP 十行单张执行卡 + 文案规格自检）
  const card = [
    `${taskRole}｜${productName} / ${platform}`,
    `任务：${task.job}`,
    `执行规则：${task.rule}`,
    `画面：${subject}；继承产品比例与 Style Lock`,
    `文案：标题「${title}」（${titleCount} 字）` +
      (subLines.length ? `；副文案 ${subLines.length} 条（每条 ${subLines.map((s) => countChars(s) + ' 字').join('、')}）` : '；副文案 0 条') +
      `；${tagLine}`,
    `排版：商品整体第一落点；${styleLock}`,
    `文字渲染方式：${renderMode === '留白排版' ? '留白排版（后期叠字）' : `模型出字：「${title}」`}`,
    `文案规格自检：标题 ${titleCount}${titleCount > 12 ? '（超 12 字建议精简）' : ''}；副文案 ${subLines.length} 条${subLines.some((s) => countChars(s) > 18) ? '（有超 18 字副文案）' : ''}；数字标签 ${tag ? 1 : 0} 个`,
    `Prompt：${genPrompt}`,
    `Negative Prompt：包装 / Logo 变形、额外配件、宣传字溢出、水印、乱码、风格漂移、人物肢体异常`,
    evidenceLine,
  ].join('\n')

  return { prompt: card, params: { size: task.size } }
}

export const EVC_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-ecom-card',
  name: '电商执行卡（视觉文案 SOP）',
  description:
    '来自 feichanggege/ecommerce-visual-copywriting-skill：电商视觉策划 SOP——证据账本、成交驱动力（6 类）、KV1 商品识别规则、文案规格计数（主图标题 ≤12 字 / 副文案 ≤18 字）、留白排版 / 模型出字、广告法合规，产出十行执行卡 + 自包含生图 Prompt',
  builtin: true,
  note: (values) => {
    const taskId = values.task ?? 'kv1'
    const t = taskId === 'kv1' ? 'KV1 首图先回答「这是什么商品」：主标题含商品名 / 品类词，缩到移动端遮住副文案仍能认出品类。' : ''
    return (
      (t ? t + ' ' : '') +
      '证据纪律：事实宣称先过证据账本（已确认 / 有依据 / 待补证 / 禁止），待补证改中性表达或删；国内平台遵守广告法（不虚构功效、背书、销量）。' +
      '文字渲染默认留白排版（后期叠字），模型出字仅限 ≤8 字短标题。'
    )
  },
  fields: evcFields,
  build: buildEvc,
}


