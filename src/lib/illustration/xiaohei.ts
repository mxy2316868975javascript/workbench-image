/**
 * 小黑 skill 的生产常量与唯一允许的偏差登记。
 *
 * 这里的 Prompt、风格 DNA、IP 段、颜色规则、约束、QA 清单、编辑 Prompt
 * 必须与 ../illustration/upstream-fixtures.ts 完全一致。
 * `illustration-fidelity.test.ts` 会逐字比较；改任何一句之前先核对上游。
 */

export interface XiaoheiStructure {
  name: XiaoheiStructureName
  suitable: string
  drawing: string
}

export type XiaoheiStructureName =
  | 'Workflow'
  | '系统局部'
  | '前后对比'
  | '角色状态'
  | '概念隐喻'
  | '方法分层'
  | '地图路线'
  | '小漫画分镜'

export const XIAOHEI_STRUCTURES: XiaoheiStructure[] = [
  {
    name: 'Workflow',
    suitable: '输入 -> 处理 -> 输出，内容生产，AI 工作流，自动化链路。',
    drawing: '左侧输入，中间小黑或怪机器处理，右侧输出，橙色箭头表达主流向。',
  },
  {
    name: '系统局部',
    suitable: '信息来源、过滤器、数据库、渲染器、agent 系统局部。',
    drawing: '只画 3-5 个核心模块，小黑参与其中一个关键动作。',
  },
  {
    name: '前后对比',
    suitable: '混乱/有序，手动/自动，分散/收拢，焦虑/稳定。',
    drawing: '左混乱，右稳定，中间橙色箭头。角色可以更夸张。',
  },
  {
    name: '角色状态',
    suitable: '用户痛点、创作者状态、工具太多、信息焦虑、卡住到跑起来。',
    drawing: '2-4 个小状态，每个状态一个短标注。',
  },
  {
    name: '概念隐喻',
    suitable: '内容工厂、信息仓库、脑内黑盒、工作流机器、自动日报。',
    drawing: '一个大的怪物件或机器，少量输入，一个输出。要有记忆点。',
  },
  {
    name: '方法分层',
    suitable: '方法论框架、系统层级、能力栈、内容系统分层。',
    drawing: '一层层盒子，不要正式金字塔；小黑在旁边搬砖或搭建。',
  },
  {
    name: '地图路线',
    suitable: '从想法到上线、用户路径、内容承接路径、学习路线。',
    drawing: '一条弯曲路径，少量节点，小黑牵线或走路。',
  },
  {
    name: '小漫画分镜',
    suitable: '失败到成功、真实过程、吐槽、使用前后变化。',
    drawing: '2-4 个小场景，每格只表达一个动作。',
  },
]

export const XIAOHEI_STRUCTURE_NAMES: XiaoheiStructureName[] = XIAOHEI_STRUCTURES.map(
  (item) => item.name,
)

export const XIAOHEI_VISUAL_DNA =
  'Pure white background. Minimalist black hand-drawn line art. Slightly wobbly pen lines. Lots of empty white space. Sparse red/orange/blue handwritten Chinese annotations. Clean absurd product-sketch feeling. No gradients, no shadows, no paper texture, no complex background, no commercial vector style, no PPT infographic look, no cute mascot poster, no children\'s illustration, no realistic UI.'

export const XIAOHEI_IP =
  '小黑, a small solid-black absurd creature with white dot eyes, tiny thin legs, blank serious expression, slightly uneven hand-drawn body shape. 小黑 must perform the core conceptual action, not decorate the scene. Make 小黑 serious, deadpan, and slightly bizarre, not cute.'

export const XIAOHEI_COLOR_USE =
  'Black for main line art and 小黑. Orange for main flow/path/arrows. Red only for key warnings/problems/results. Blue only for secondary notes or feedback/system state.'

export const XIAOHEI_CONSTRAINTS =
  'One image explains only one core structure. Keep the main subject around 40%-60% of the canvas. Preserve at least 35% blank white space. Use at most 5-8 short handwritten Chinese labels. Do not write a title in the top-left corner. Do not write the structure type on the image. Do not make it a formal diagram, course slide, or dense explainer. Do not copy prior examples or reuse known case compositions unless explicitly requested; invent a fresh visual metaphor for this specific article. It should be clear but not instructional, interesting but not childish, strange but clean.'

export const XIAOHEI_IP_PROFILE = {
  definition:
    '小黑是 Ian 中文正文配图的固定视觉 IP。默认每张图都要出现小黑。小黑不是吉祥物，不是贴纸，不是可爱装饰，而是正在认真参与系统运转的荒诞工作者。',
  appearance: [
    '黑色实心小怪物。',
    '白色圆点眼睛。',
    '细腿，偶尔有细胳膊。',
    '身体可以是圆柱、黑豆、黑盒、漏斗、影子、洞口、机器内部黑块。',
    '轮廓略微不规则，有手绘感。',
    '表情空、呆、冷静、认真。',
  ],
  personality: [
    '很认真，但做的事有点荒诞。',
    '像一个低调的系统操作员。',
    '冷幽默，不卖萌。',
    '有点笨拙，但不蠢。',
    '像在白板草图里真的负责某个工作。',
  ],
  duties: [
    '搬运素材。',
    '拉线汇聚信息源。',
    '卡在断点里。',
    '在机器里操作“判断”杆。',
    '变成筛选漏斗。',
    '切开“素材鱼”。',
    '盖章承接话术。',
    '牵着承接路径。',
    '举警告牌看坑。',
    '从洞里伸手但接不住内容。',
    '在旁边搬砖、搭桥、开门、分拣、记录。',
  ],
  prohibitions: [
    '不要把小黑画成过度可爱的吉祥物。',
    '不要画成儿童卡通角色。',
    '不要给小黑复杂服装、表情包、闪亮眼睛。',
    '不要让小黑只是站在角落里看。',
    '不要让小黑抢走结构表达。',
    '不要把小黑画得太商业、太圆润、太精致。',
  ],
  judgment:
    '如果去掉小黑，图的核心隐喻还能完全成立，说明小黑太装饰了；要重写提示词，让小黑成为动作主体。',
} as const

export const XIAOHEI_METAPHOR_STEPS = [
  '1. 把抽象概念换成一个物理动作：卡住、漏掉、变重、分拣、沉淀、发酵、开门、折叠、拆包、回流。',
  '2. 把系统结构换成一个低科技物件：坏掉的机器、纸箱、抽屉、水管、邮筒、怪表盘、秤、井、梯子、奇怪工位。',
  '3. 让小黑承担动作：不是站旁边，而是卡在机器里、拉错线、守门、搬运、修补、称重、扶梯子、记录、把东西塞进某个怪装置。',
] as const

export const XIAOHEI_PROP_POOL = [
  '纸箱',
  '抽屉',
  '旧机器',
  '漏斗',
  '秤',
  '邮筒',
  '门',
  '井',
  '梯子',
  '水管',
  '线团',
  '闸门',
  '转盘',
  '黑盒',
  '打孔器',
  '压面机',
  '晾衣绳',
  '怪工位',
] as const

export const XIAOHEI_ACTION_POOL = [
  '拉',
  '扛',
  '塞',
  '捞',
  '压',
  '称',
  '缝',
  '剪',
  '拧',
  '守',
  '推',
  '接',
  '拆',
  '标记',
  '回收',
] as const

export const XIAOHEI_COPY_BLACKLIST = [
  '传送带两个断点',
  '小黑在内容机器里拉判断杆',
  '小黑变漏斗分拣流量/信任/转化',
  '小黑切素材鱼',
  '小黑牵承接路径',
  '小黑拉三层信息源',
  '三个小黑分别拿喇叭/搭桥/开门',
  '小黑盖章话术工具箱',
  '小黑举牌看常见坑路径',
] as const

/** 单张母版 QA：AI 只负责插画层，文字由排版层保证。 */
export const XIAOHEI_NOTEXT_QA_MUST_PASS = [
  '是 16:9 横版。',
  '背景是干净白底。',
  '有小黑。',
  '小黑承担核心动作，不只是装饰。',
  '没有复刻旧案例构图，而是为当前文章生成了新隐喻。',
  '画面怪诞、有创意、有意思。',
  '简洁清爽，主体不超过画面约 60%。',
  '一张图只讲一个核心结构。',
  '画面里没有任何文字、字母、数字、标题、标注或水印。',
  '顶部约 12%、底部约 20% 保持干净白面，给排版留位。',
  '橙色只用于主路径或箭头。',
  '红色只用于重点、问题、提醒或结果。',
  '蓝色只用于补充说明、反馈或系统状态。',
] as const

export const XIAOHEI_NOTEXT_QA_FAILURE_SIGNALS = [
  '画面里出现任何中文、英文、数字或手写标注。',
  '顶部或底部被主体占满，没有排版留白。',
  '左上角有“常见坑 / Workflow / 系统架构图 / 路线图”等标题。',
  '小黑像吉祥物、表情包或可爱卡通。',
  '画面像 PPT、课程课件、正式流程图。',
  '元素太多、箭头太多、节点太多。',
  '背景有纸纹、阴影、渐变、米色、噪点。',
  '真实 UI 截图或科技感界面。',
  '画面太死板，没有荒诞隐喻。',
  '和旧案例构图过于相似。',
] as const

export const XIAOHEI_NOTEXT_QA_ITERATIONS = [
  '有文字：重生成，强调画面里不要出现任何文字、字母、数字、标题、标注或水印。',
  '主体太满：缩小主体，顶部和底部留出干净白面。',
  '太普通：让小黑成为动作主体，加入一个奇怪但成立的隐喻。',
  '太复杂：删节点，只保留一个动作和 2-3 个道具。',
  '太可爱：强调 deadpan、blank serious expression、not cute、not mascot。',
  '太像旧案例：保留核心意思，换掉主物件和小黑动作。',
] as const

export const XIAOHEI_QA_MUST_PASS = [
  '是 16:9 横版。',
  '背景是干净白底。',
  '有小黑。',
  '小黑承担核心动作，不只是装饰。',
  '没有复刻旧案例构图，而是为当前文章生成了新隐喻。',
  '画面怪诞、有创意、有意思。',
  '简洁清爽，主体不超过画面约 60%。',
  '一张图只讲一个核心结构。',
  '中文标注少、短、能读。',
  '橙色只用于主路径或箭头。',
  '红色只用于重点、问题、提醒或结果。',
  '蓝色只用于补充说明、反馈或系统状态。',
] as const

export const XIAOHEI_QA_FAILURE_SIGNALS = [
  '左上角有“常见坑 / Workflow / 系统架构图 / 路线图”等标题。',
  '小黑像吉祥物、表情包或可爱卡通。',
  '画面像 PPT、课程课件、正式流程图。',
  '元素太多、箭头太多、节点太多。',
  '文字变成大段解释。',
  '背景有纸纹、阴影、渐变、米色、噪点。',
  '真实 UI 截图或科技感界面。',
  '中文错字严重或标注不可读。',
  '画面太死板，没有荒诞隐喻。',
  '和 `assets/examples/` 里的旧案例构图过于相似。',
] as const

export const XIAOHEI_QA_ITERATIONS = [
  '太普通：让小黑成为动作主体，加入一个奇怪但成立的隐喻。',
  '太复杂：删节点，只保留一个动作和 3-5 个短标注。',
  '太可爱：强调 deadpan、blank serious expression、not cute、not mascot。',
  '太 PPT：去掉标题、边框、整齐网格和过多箭头，改成手绘场景。',
  '太像旧案例：保留核心意思，换掉主物件和小黑动作。',
  '文字错：优先局部编辑；错得多就重生成并减少标注数量。',
] as const

export const XIAOHEI_EDIT_REMOVE_TITLE =
  'Edit the provided image. Remove only the handwritten title "{要删除的文字}" and its underline from the top-left corner. Fill that area with the same clean white background, matching the surrounding blank paper. Preserve everything else exactly: characters, labels, paths, line style, composition, aspect ratio, and image quality. Do not add any new text or objects.'

export const XIAOHEI_EDIT_STRENGTHEN_CHARACTER =
  'Regenerate this illustration with the same core meaning and simple layout, but make 小黑 more central to the conceptual action. 小黑 should be doing the strange work that explains the idea, not standing beside the diagram. Keep it clean, sparse, hand-drawn, and not cute.'

export const XIAOHEI_WORKFLOW_STEPS = [
  '消化正文',
  '先出配图策略',
  '单张生成',
  '检查与迭代',
  '保存交付',
] as const

/**
 * 有意偏差登记。
 * 默认答案是「不改上游」；新增偏差必须先在这里登记并补测试。
 */
export interface XiaoheiDeviation {
  id: string
  scope: string
  reason: string
  test: string
}

export const XIAOHEI_DEVIATIONS: XiaoheiDeviation[] = [
  {
    id: 'output-16x9-white-padding',
    scope: '输出层',
    reason:
      '上游要求 16:9，当前生图端点通常只支持 1536x1024（3:2）。Prompt 保持 16:9 原文不变，生成后左右补纯白到 1820x1024，不裁剪内容。',
    test: 'src/lib/illustration/illustration-padding.test.ts',
  },
  {
    id: 'qa-automation',
    scope: 'QA 辅助',
    reason:
      '上游是人工检查清单。这里把同一份 12+10+6 清单交给视觉模型逐条判断，判定项不变，最终仍由用户手动确认。',
    test: 'src/lib/illustration/illustration-qa.test.ts',
  },
  {
    id: 'custom-ip-advanced',
    scope: '高级模式',
    reason:
      '默认路径严格使用小黑。自定义 IP 只在高级模式启用，只替换最终 Prompt 的 IP 段和颜色规则里的角色名；风格 DNA、颜色语义、约束、QA 判定项不变，UI 明确标注非原生流程。',
    test: 'src/lib/illustration/illustration-fidelity.test.ts',
  },
  {
    id: 'no-text-single-template',
    scope: '单张成品模板',
    reason:
      'AI 只画无字插画，标题、核心观点和 labels 由 Canvas 排版层绘制；移除上游的手写标注要求，顶部 12%、底部 20% 留给文案区。旧项目仍使用上游 Prompt 并导出原图。',
    test: 'src/lib/illustration/render/render.test.ts',
  },
]
