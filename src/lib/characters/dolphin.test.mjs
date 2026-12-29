import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDolphinDraft,
  DOLPHIN_SHOT_IDS,
  isUnmodifiedLegacyDolphin,
  isUnmodifiedVintageDolphin,
} from './dolphin.ts'
import { sanitizeCard, validateDraft } from './validate.ts'

test('内置角色豚啵啵使用亮面卡通画风并通过角色卡保存校验', () => {
  const draft = buildDolphinDraft()
  assert.equal(draft.name, '豚啵啵')
  assert.deepEqual(validateDraft(draft, 2), [])
  assert.ok(draft.style.includes('Clean glossy digital cartoon'))
  assert.ok(draft.lineStyle.includes('亮面厚涂卡通'))
  assert.equal(draft.redrawUseOwnStyle, true)
  assert.ok(draft.flexible.includes('临时配饰'))
  assert.ok(draft.acting.includes('一次性配角'))
  assert.equal(draft.shots.filter((shot) => shot.role === 'cover').length, 1)
  assert.deepEqual(
    draft.shots.map((shot) => shot.id),
    [DOLPHIN_SHOT_IDS.cover, DOLPHIN_SHOT_IDS.threeViewSheet, DOLPHIN_SHOT_IDS.expressionPoseSheet],
  )
  assert.ok(draft.shots.every((shot) => shot.prompt.length <= 4000))
  assert.equal(draft.expressions.length, 8)
  assert.equal(draft.poses.length, 6)
  assert.ok(draft.shots.every((shot) => !shot.view))
  const sanitized = sanitizeCard({
    ...draft,
    id: 'dolphin-v3',
    coverImageId: null,
    referenceImageIds: [],
    favorite: false,
    archived: 0,
    createdAt: 1,
    updatedAt: 1,
  })
  assert.equal(sanitized?.redrawUseOwnStyle, true)
})

test('旧亮面 v1 未修改的豚啵啵卡可被自动迁移识别，修改过或新版不会被误判', () => {
  const current = buildDolphinDraft()
  const legacy = {
    ...current,
    id: 'legacy-dolphin',
    coverImageId: 'cover',
    referenceImageIds: [],
    favorite: false,
    archived: 0,
    createdAt: 1,
    updatedAt: 1,
    species: '拟人 · Q 版海豚宝宝',
    proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
    face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红、张嘴大笑；头顶后侧小背鳍；默认明朗好奇的笑脸',
    outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
    markers:
      '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
    lineStyle: '亮面厚涂卡通，清晰深蓝描边，柔和渐变高光与轻微立体体积，圆润光滑；无纸纹、无彩铅线、无水彩颗粒',
    flexible: '表情、姿势、手里道具、背景配色、场景',
    acting:
      '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾巴和配色不变；多角色场景只通过身体颜色区分，不加帽子、领结、围裙等额外配饰。',
    notes:
      '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；画面里默认不出现第二角色。',
    tags: ['治愈', '萌系', '拟人', '海豚宝宝', '厚涂', '亮面', 'IP 形象', '贴纸'],
    shots: ['dolphin-cover', 'dolphin-front', 'dolphin-side', 'dolphin-back'].map((id) => ({
      ...current.shots[0],
      id,
    })),
    expressions: current.expressions.slice(0, 5),
    poses: current.poses.slice(0, 4),
  }
  delete legacy.redrawUseOwnStyle
  assert.equal(isUnmodifiedLegacyDolphin(legacy), true)
  assert.equal(isUnmodifiedVintageDolphin(legacy), false)
  assert.equal(isUnmodifiedLegacyDolphin({ ...legacy, flexible: '改过可变项' }), false)
  assert.equal(
    isUnmodifiedLegacyDolphin({
      ...legacy,
      ...current,
      id: 'new-dolphin',
      coverImageId: 'x',
      referenceImageIds: ['a', 'b'],
      favorite: false,
      archived: 0,
      createdAt: 1,
      updatedAt: 1,
    }),
    false,
  )
})

test('上一轮复古 v2 未修改的豚啵啵卡可被自动迁移识别', () => {
  const current = buildDolphinDraft()
  const vintage = {
    ...current,
    id: 'vintage-dolphin',
    coverImageId: 'cover',
    referenceImageIds: ['a', 'b'],
    favorite: false,
    archived: 0,
    createdAt: 1,
    updatedAt: 1,
    face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红；头顶后侧小背鳍；默认明朗好奇的笑脸',
    lineStyle:
      '复古博物图鉴铜版画墨线与水彩淡彩：棕黑细墨线、交叉排线和点刻阴影、低饱和海豚蓝/暖白/珊瑚粉/旧金黄，保留皮肤柔和高光但不用厚涂卡通和 3D 光泽',
    style:
      'Vintage natural-history engraving: fine dark-brown ink lines, dense cross-hatching and stippled shading, muted watercolor and gouache washes, aged parchment with subtle fibers and soft warm vignette. Keep desaturated ocean-blue, warm white, coral-pink blush and muted star-yellow accents. No flat vector, glossy 3D, neon colors or photo texture.',
    acting:
      '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾鳍、蓝白配色、纸尿裤本体与印花不变。可按文案加入临时配饰和场景型装扮道具，但不能遮挡或替换纸尿裤本体，不加成年人类服装。允许按语义出现海洋小生物、泡泡/水滴精灵、其他颜色的海豚或拟人伙伴和一次性配角，配角不抢主体并保持复古图鉴画法。多角色场景用体型、配色和位置区分。',
    notes:
      '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；临时配饰和配角可按文案出现但不能改变本体结构与识别锚点；复古图鉴墨线淡彩是统一画风。',
    tags: ['治愈', '萌系', '拟人', '海豚宝宝', '复古图鉴', '墨线淡彩', 'IP 形象', '贴纸'],
  }
  delete vintage.redrawUseOwnStyle
  assert.equal(isUnmodifiedVintageDolphin(vintage), true)
  assert.equal(isUnmodifiedLegacyDolphin(vintage), false)
  assert.equal(isUnmodifiedVintageDolphin({ ...vintage, notes: '改过说明' }), false)
  assert.equal(isUnmodifiedVintageDolphin(current), false)
})
