import assert from 'node:assert/strict'
import test from 'node:test'

const { DEFAULT_STYLE_PROMPT, buildCoverPrompt, buildPanelPrompt } = await import('./prompt.ts')

const dolphinCard = `豚啵啵
名称：豚啵啵
物种：拟人 · Q 版海豚宝宝
比例：约 2 头身，大头小身
头脸：圆润海豚头；深蓝大眼带双白色高光、珊瑚粉腮红、张嘴大笑；默认明朗好奇的笑脸
线条：亮面厚涂卡通，清晰深蓝描边，柔和渐变高光与轻微立体体积，圆润光滑；无纸纹、无彩铅线、无水彩颗粒
标志物：无指鳍状小手
禁改：2 头身比例、海豚蓝皮肤 + 白色肚皮、亮面厚涂卡通 + 清晰深蓝描边
可变：表情、姿势、手里道具、背景配色、场景
表演：情绪基线是明朗、友好、好奇、爱玩；动作可以夸张`

test('单格提示词：角色表演优先于插画简述，并要求五官、动作朝向与不照搬参考图', () => {
  const prompt = buildPanelPrompt({
    characterPrompt: dolphinCard,
    characterRefCount: 1,
    brief: '角色站在奇珍柜前，柜中摆着沙漏、天平与铜镜。',
    expression: '眉头微皱、眼睛看向柜内沙漏、嘴角平直、头部微低',
    action: '侧身面向左侧奇珍柜、上身前倾约 30°',
    gesture: '靠近柜门一侧的鳍手抬起指向沙漏',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  const performanceIndex = prompt.indexOf('角色表演（最高优先级')
  const illustrationIndex = prompt.indexOf('画面简述：')
  assert.ok(performanceIndex >= 0)
  assert.ok(illustrationIndex >= 0 && performanceIndex > illustrationIndex)
  assert.ok(prompt.includes('覆盖角色参考图的默认表情、视线和姿势'))
  assert.ok(prompt.includes('表情：眉头微皱、眼睛看向柜内沙漏、嘴角平直、头部微低'))
  assert.ok(prompt.includes('动作：侧身面向左侧奇珍柜、上身前倾约 30°'))
  assert.ok(prompt.includes('手势：靠近柜门一侧的鳍手抬起指向沙漏'))
  assert.ok(prompt.includes('表情要求：必须通过眉毛、眼睛、嘴角、视线方向和头部角度把情绪画出来'))
  assert.ok(prompt.includes('动作要求：必须画出明确的面向 / 侧身 / 背对、身体前倾或后仰、重心高低以及与道具的互动'))
  assert.ok(prompt.includes('不要沿用角色参考图的默认表情、正向站姿、视线方向和手部姿势'))
  assert.ok(prompt.includes('没有手指的角色不要硬画人类手指，用鳍手、前肢、翅膀等完成指向、抵住、托起、环抱等动作'))
  assert.ok(prompt.includes('插画铺满整张画面'))
  assert.ok(prompt.includes('不要预留空白标题区，不要画标题框、色块底框、横幅或分隔线'))
  assert.ok(prompt.includes('版式复核（最高优先级）：插画必须铺满整张单格'))
  assert.equal(prompt.includes('完全留空'), false)
})

test('单格提示词：角色卡原文与画风描述保持不变，不被表演约束改写', () => {
  const style = '自定义画风：做旧羊皮纸与墨线淡彩。'
  const prompt = buildPanelPrompt({
    characterPrompt: dolphinCard,
    characterRefCount: 2,
    brief: '角色伏在木桌前。',
    expression: '眼睛看向纸面',
    action: '上身前倾伏在桌前',
    gesture: '前肢压住纸面',
    stylePrompt: style,
  })
  assert.ok(prompt.includes('张嘴大笑'))
  assert.ok(prompt.includes('线条：亮面厚涂卡通，清晰深蓝描边'))
  assert.ok(prompt.includes('无纸纹、无彩铅线、无水彩颗粒'))
  assert.ok(prompt.includes('禁改：2 头身比例、海豚蓝皮肤 + 白色肚皮、亮面厚涂卡通 + 清晰深蓝描边'))
  assert.ok(prompt.includes(style))
  assert.ok(prompt.includes('角色保留参考角色的比例与辨识特征，但用复古图鉴的墨线淡彩方式直接画在羊皮纸上'))
  assert.ok(prompt.includes('参考图 1–2 中的角色'))
  assert.ok(prompt.includes('参考图 3 是复古博物图鉴风格参考'))
})

test('单格提示词：表演字段为空时也带默认表演指令', () => {
  const prompt = buildPanelPrompt({
    characterPrompt: '原创角色',
    characterRefCount: 1,
    brief: '角色站在木桥一端。',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('角色表演（最高优先级'))
  assert.ok(prompt.includes('表情：与文案情绪一致、五官清晰可辨的表情'))
  assert.ok(prompt.includes('动作：与文案含义呼应、带明确身体朝向的动作'))
  assert.ok(prompt.includes('手势：按角色肢体结构完成清晰的指向或互动动作'))
})

test('单格提示词：多参考图说明、景别造型、细节丰富度与质检反馈被拼入', () => {
  const prompt = buildPanelPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 3,
    brief: '角色抱着贝壳站在浪花旁。',
    shot: '全身侧身，微俯视',
    staging: '戴潜水镜，旁边一只小海星',
    feedback: '缺少背鳍和纸尿裤印花',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('多张角色参考图是同一角色的封面、三视图设定板或表情动作设定板'))
  assert.ok(prompt.includes('镜头与构图：全身侧身，微俯视'))
  assert.ok(prompt.includes('角色造型：戴潜水镜，旁边一只小海星'))
  assert.ok(prompt.includes('角色细节要求：按角色设定逐项画出标志物'))
  assert.ok(prompt.includes('不要简化成纯色块、无描边剪影'))
  assert.ok(prompt.includes('上一版角色质检问题：缺少背鳍和纸尿裤印花'))
  assert.ok(prompt.includes('参考图 4 是复古博物图鉴风格参考'))
})

test('单格提示词：scene/lighting/layers 拼入导演块并带正面丰富度目标', () => {
  const prompt = buildPanelPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 1,
    brief: '角色在窗边指着陶罐，前景桌沿遮挡。',
    shot: '七分身侧身，微俯视',
    scene: '旧木窗边的小书桌，背景窗棂与墙面构成纵深',
    lighting: '左侧暖黄侧光，道具投下朝右的柔和长影',
    layers: '前景桌沿虚化遮挡，中景角色与陶罐互动，背景可见窗棂',
    staging: '围巾沾着水珠，桌角蹲着小青蛙',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('场景与环境：旧木窗边的小书桌'))
  assert.ok(prompt.includes('光影与氛围：左侧暖黄侧光'))
  assert.ok(prompt.includes('画面层次：前景桌沿虚化遮挡'))
  assert.ok(prompt.includes('画面密度：主体清晰'))
  assert.ok(prompt.includes('角色与 2–3 个语义道具发生明确互动'))
  const briefIndex = prompt.indexOf('画面简述：角色在窗边')
  const shotIndex = prompt.indexOf('镜头与构图：')
  const stylePriorityIndex = prompt.indexOf('画风、材质表现和旧纸质感以风格段为准')
  assert.ok(briefIndex >= 0 && shotIndex > briefIndex && stylePriorityIndex > shotIndex)
})

test('封面提示词加入风格优先级、多参考图说明与细节要求', () => {
  const prompt = buildCoverPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 3,
    title: '测试',
    expression: '开心',
    action: '挥手',
    gesture: '前肢举起',
    props: ['贝壳'],
    composition: '',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('画风、材质表现和旧纸质感以风格段为准'))
  assert.ok(prompt.includes('多张角色参考图是同一角色'))
  assert.ok(prompt.includes('角色细节要求：按角色设定逐项画出标志物'))
  assert.ok(prompt.includes('画面丰富度目标（中等偏高，不堆满）'))
  assert.ok(prompt.includes('场景与环境：'))
  assert.ok(prompt.includes('光影与氛围：'))
  assert.ok(prompt.includes('画面层次：'))
  assert.ok(prompt.includes('插画铺满整张画面'))
  assert.ok(prompt.includes('不要预留空白标题区，不要画标题框、色块底框、横幅或分隔线'))
})

test('封面提示词：场景光影层次、系列规划与封面质检反馈被拼入', () => {
  const prompt = buildCoverPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 1,
    title: '测试',
    expression: '开心',
    action: '挥手',
    gesture: '前肢举起',
    props: ['贝壳'],
    composition: '角色居中偏下',
    scene: '带雨痕的窗台边，背景有藤椅和绿植',
    lighting: '右侧低角度夕照，角色带暖色轮廓光',
    layers: '前景窗沿与贝壳，中景角色，背景房间纵深',
    staging: '戴草帽，脚边蹲着小海星',
    feedback: '背景太空、缺少前景遮挡',
    seriesHint: '整组视觉概念：同一只海豚的日常',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('场景与环境：带雨痕的窗台边'))
  assert.ok(prompt.includes('光影与氛围：右侧低角度夕照'))
  assert.ok(prompt.includes('画面层次：前景窗沿与贝壳'))
  assert.ok(prompt.includes('角色造型与状态：戴草帽'))
  assert.ok(prompt.includes('系列视觉规划：整组视觉概念'))
  assert.ok(prompt.includes('上一版质检问题：背景太空、缺少前景遮挡'))
})

test('封面提示词：保留封面要求，同时加入参考图覆盖与肢体适配约束', () => {
  const prompt = buildCoverPrompt({
    characterPrompt: dolphinCard,
    characterRefCount: 1,
    title: '你不是累，是悬着',
    expression: '眉头微皱、眼睛睁大、嘴巴张开',
    action: '被细绳悬吊在半空、身体僵直',
    gesture: '摊开双鳍手、掌心朝上'.replace('掌心', ''),
    props: ['沙漏', '砝码'],
    composition: '角色居中偏左，右侧留白放大标题',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('角色表演（最高优先级，覆盖角色参考图的默认表情、视线和姿势）'))
  assert.ok(prompt.includes('封面大标题后期叠加'))
  assert.ok(prompt.includes('封面要求：一眼能看懂主题，角色表情夸张但自然、动作和手势有张力'))
  assert.ok(prompt.includes('角色参考图只用于角色长相、比例、配色和标志物'))
  assert.ok(prompt.includes('没有手指的角色不要硬画人类手指'))
  assert.ok(prompt.includes('张嘴大笑'))
})

test('角色自带画风：不附带风格参考图说明，保留羊皮纸双格版式并严格按风格段绘制', () => {
  const glossy = 'Clean glossy digital cartoon illustration, bright saturated colors.'
  const panel = buildPanelPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 3,
    brief: '角色抱着贝壳站在浪花旁。',
    shot: '全身侧身',
    staging: '戴潜水镜',
    stylePrompt: glossy,
    styleReference: false,
  })
  assert.ok(panel.includes('不使用额外风格参考图'))
  assert.ok(!panel.includes('是复古博物图鉴风格参考'))
  assert.ok(!panel.includes('用复古图鉴的墨线淡彩方式重绘'))
  assert.ok(panel.includes(glossy))
  assert.ok(panel.includes('插画铺满整张画面'))
  assert.ok(panel.includes('不要预留空白标题区'))
  assert.ok(panel.includes('不再绘制内嵌圆角框、奶油卡纸或米色标题带'))
  assert.ok(panel.includes('禁止沿用参考图的亮面 3D、厚涂高光、圆角画框或卡片样式'))
  assert.ok(panel.includes('角色参考图只用于角色长相、比例、配色和标志物'))

  const cover = buildCoverPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 3,
    title: '测试',
    expression: '开心',
    action: '挥手',
    gesture: '前肢举起',
    props: ['贝壳'],
    composition: '',
    stylePrompt: glossy,
    styleReference: false,
  })
  assert.ok(cover.includes('不使用额外风格参考图'))
  assert.ok(!cover.includes('是复古博物图鉴风格参考'))
  assert.ok(cover.includes(glossy))
  assert.ok(cover.includes('插画铺满整张画面'))
  assert.ok(cover.includes('不要预留空白标题区'))
  assert.ok(cover.includes('不再绘制内嵌圆角框、奶油卡纸或米色标题带'))
})

test('单格提示词：导演字段按顺序注入并区分有/无配角与情绪约束', () => {
  const prompt = buildPanelPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 1,
    brief: '角色在展示柜前指向奶贝。',
    expression: '眉头轻挑、眼睛睁大、嘴角微张',
    action: '侧身面向左侧展示柜、前倾、踮脚',
    gesture: '前肢抬起指向奶贝',
    shot: '七分身侧面，微微俯视',
    scene: '面包店透明展示柜前',
    landmark: '左侧芋泥奶贝托盘',
    foreground: '左下角玻璃反光与托盘边缘虚化',
    lighting: '左侧暖黄灯光，投影落向右侧',
    layers: '前景托盘虚化，中景角色，背景操作台纵深',
    emotionBeat: '挑花眼的期待，视线在展示柜左右移动',
    storyAction: '踮脚伸鳍指向芋泥奶贝',
    props: ['奶贝', '木托盘'],
    characterChange: '戴厨师帽、系围裙、脸颊沾面粉',
    companion: '小水滴精灵（帮手）：托着奶贝从柜边探身',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('叙事动作：踮脚伸鳍指向芋泥奶贝'))
  assert.ok(prompt.includes('情绪节拍：挑花眼的期待'))
  assert.ok(prompt.includes('场景地标：左侧芋泥奶贝托盘'))
  assert.ok(prompt.includes('前景遮挡：左下角玻璃反光与托盘边缘虚化'))
  assert.ok(prompt.includes('1. 奶贝'))
  assert.ok(prompt.includes('2. 木托盘'))
  assert.ok(prompt.includes('人物变化：戴厨师帽、系围裙、脸颊沾面粉'))
  assert.ok(prompt.includes('必须出现配角——小水滴精灵'))
  assert.ok(prompt.includes('禁止所有格都画成张嘴大笑或看镜头'))
  assert.ok(prompt.indexOf('画面简述：') < prompt.indexOf('镜头与构图：'))
  assert.ok(prompt.indexOf('镜头与构图：') < prompt.indexOf('角色表演（最高优先级'))
  assert.ok(prompt.indexOf('角色表演（最高优先级') < prompt.indexOf('语义道具'))
  assert.ok(prompt.indexOf('语义道具') < prompt.indexOf('场景与环境：'))
  assert.ok(prompt.indexOf('场景与环境：') < prompt.indexOf('叙事动作：'))

  const solo = buildPanelPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 1,
    brief: '角色在窗边看书。',
    companion: '无额外配角',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(solo.includes('至少 2 处可见变化') || solo.includes('人物变化：'))
  assert.ok(solo.includes('本格不要出现额外角色'))
})

test('封面提示词：新封面字段与情绪/配角约束注入', () => {
  const prompt = buildCoverPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 1,
    title: '测试封面',
    expression: '惊喜',
    action: '举起托盘',
    gesture: '前肢托举',
    props: ['奶贝'],
    composition: '角色居中偏左',
    scene: '面包店展示柜前',
    lighting: '暖黄侧光',
    layers: '前景托盘，中景角色，背景货架',
    staging: '戴厨师帽',
    emotionBeat: '发现宝藏的惊喜，视线落在托盘上',
    foreground: '左下角托盘边缘虚化',
    characterChange: '戴厨师帽、系围裙、脸颊沾面粉',
    companion: '小水滴精灵（帮手）：举着奶贝跟在旁边',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('情绪节拍：发现宝藏的惊喜'))
  assert.ok(prompt.includes('前景遮挡：左下角托盘边缘虚化'))
  assert.ok(prompt.includes('人物变化：戴厨师帽、系围裙'))
  assert.ok(prompt.includes('必须出现配角——小水滴精灵'))
})

test('单格提示词：结构化道具逐条编号、构图/背景/色彩/派生层次拼入', () => {
  const prompt = buildPanelPrompt({
    characterPrompt: '豚啵啵',
    characterRefCount: 1,
    brief: '角色在展示柜前指向奶贝。',
    expression: '眉头轻挑、眼睛睁大、嘴角微张',
    action: '侧身面向左侧展示柜并前倾',
    gesture: '前肢抬起指向奶贝',
    shot: '七分身侧面，微俯视',
    composition: '主体位于画面左 1/3，占插画区高度约 60%，焦点在左侧展示柜，桌面线位于插画区 55% 高度',
    scene: '面包店透明展示柜前，左侧玻璃柜摆满芋泥奶贝',
    landmark: '左侧芋泥奶贝托盘',
    foreground: '左下角玻璃反光与托盘边缘虚化遮挡',
    backgroundDetails: ['背景木架上的成排陶罐', '玻璃窗上的暖黄反光'],
    lighting: '左侧暖黄灯光照在玻璃柜上，影子落在右侧地面',
    palette: '主色暖赭与米黄，点缀砖红',
    emotionBeat: '挑花眼的期待，视线在展示柜左右移动',
    storyAction: '踮脚伸鳍指向展示柜里的奶贝',
    props: [
      { name: '芋泥奶贝', position: '左侧展示柜下层托盘里', interaction: '角色右前肢指向并触碰', occlusion: '无遮挡' },
      {
        name: '木托盘',
        position: '角色左手边柜台台面',
        interaction: '角色左前肢扶住托盘边缘',
        occlusion: '被前景桌沿轻微遮挡',
      },
    ],
    characterChange: '戴厨师帽、系围裙、脸颊沾面粉',
    companion: '小水滴精灵（帮手）：托着奶贝从柜边探身',
    stylePrompt: DEFAULT_STYLE_PROMPT,
  })
  assert.ok(prompt.includes('镜头与构图：七分身侧面，微俯视；主体位于画面左 1/3'))
  assert.ok(
    prompt.includes('1. 芋泥奶贝：位于左侧展示柜下层托盘里；与角色互动：角色右前肢指向并触碰；遮挡关系：无遮挡'),
  )
  assert.ok(
    prompt.includes(
      '2. 木托盘：位于角色左手边柜台台面；与角色互动：角色左前肢扶住托盘边缘；遮挡关系：被前景桌沿轻微遮挡',
    ),
  )
  assert.ok(prompt.includes('背景陈设：背景木架上的成排陶罐、玻璃窗上的暖黄反光'))
  assert.ok(prompt.includes('色彩：主色暖赭与米黄，点缀砖红'))
  assert.ok(prompt.includes('画面层次：前景左下角玻璃反光与托盘边缘虚化遮挡；中景面包店透明展示柜前'))
  assert.equal(prompt.includes('插画：'), false)
})
