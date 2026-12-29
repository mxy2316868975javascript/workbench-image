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
    topBlankRatio: 0.22,
    illustrationTopRatio: 0.24,
  })
  const performanceIndex = prompt.indexOf('角色表演（最高优先级')
  const illustrationIndex = prompt.indexOf('插画：')
  assert.ok(performanceIndex >= 0)
  assert.ok(illustrationIndex > performanceIndex)
  assert.ok(prompt.includes('覆盖角色参考图的默认表情、视线和姿势'))
  assert.ok(prompt.includes('表情：眉头微皱、眼睛看向柜内沙漏、嘴角平直、头部微低'))
  assert.ok(prompt.includes('动作：侧身面向左侧奇珍柜、上身前倾约 30°'))
  assert.ok(prompt.includes('手势：靠近柜门一侧的鳍手抬起指向沙漏'))
  assert.ok(prompt.includes('表情要求：必须通过眉毛、眼睛、嘴角、视线方向和头部角度把情绪画出来'))
  assert.ok(prompt.includes('动作要求：必须画出明确的面向 / 侧身 / 背对、身体前倾或后仰、重心高低以及与道具的互动'))
  assert.ok(prompt.includes('不要沿用角色参考图的默认表情、正向站姿、视线方向和手部姿势'))
  assert.ok(prompt.includes('没有手指的角色不要硬画人类手指，用鳍手、前肢、翅膀等完成指向、抵住、托起、环抱等动作'))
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
  assert.ok(prompt.includes('角色保留参考角色的比例与辨识特征，但用复古图鉴的墨线淡彩方式重绘。'))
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
  assert.ok(prompt.includes('角色造型与配角：戴潜水镜，旁边一只小海星'))
  assert.ok(prompt.includes('角色细节要求：按角色设定逐项画出标志物'))
  assert.ok(prompt.includes('不要简化成纯色块、无描边剪影'))
  assert.ok(prompt.includes('上一版角色质检问题：缺少背鳍和纸尿裤印花'))
  assert.ok(prompt.includes('参考图 4 是复古博物图鉴风格参考'))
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
})

test('封面提示词：保留封面要求，同时加入参考图覆盖与肢体适配约束', () => {
  const prompt = buildCoverPrompt({
    characterPrompt: dolphinCard,
    characterRefCount: 1,
    title: '你不是累，是悬着',
    subtitle: '先做五分钟',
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
  assert.ok(panel.includes('只保留做旧羊皮纸底和边框'))
  assert.ok(panel.includes('背景与边框仍保留做旧羊皮纸底和双线框'))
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
  assert.ok(cover.includes('只保留做旧羊皮纸底和边框'))
  assert.ok(cover.includes('背景仍保留做旧羊皮纸底和双线框'))
})
