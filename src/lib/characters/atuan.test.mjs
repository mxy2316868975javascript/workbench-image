import assert from 'node:assert/strict'
import test from 'node:test'
import { ATUAN_SHOT_IDS, ATUAN_SHOTS, buildAtuanDraft } from './atuan.ts'
import { buildCharacterPrompt, buildCharacterTextProfile } from './prompt.ts'
import { validateDraft } from './validate.ts'

test('阿团内置角色带封面、三视图和全套设定镜头', () => {
  const draft = buildAtuanDraft()

  assert.equal(draft.name, '阿团')
  assert.equal(draft.shots.length, 9)
  assert.equal(draft.threeViewsInitialized, true)
  assert.equal(draft.palette.length, 6)
  assert.equal(draft.locks.length, 6)
  assert.match(draft.acting, /手要露出来/)
  assert.ok(draft.locks.some((lock) => lock.includes('身体可以夸张')))
  assert.match(buildCharacterPrompt(draft), /表演：.*手要露出来/)
  assert.deepEqual(draft.tags, ['古风', 'Q版', '摆烂', '丧萌', '表情包', '双格漫画', '治愈', '日常'])

  const cover = draft.shots.filter((shot) => shot.role === 'cover')
  assert.equal(cover.length, 1)
  assert.equal(cover[0]?.id, ATUAN_SHOT_IDS.cover)
  assert.deepEqual(
    draft.shots.filter((shot) => shot.view).map((shot) => shot.view),
    ['front', 'side', 'back'],
  )

  assert.deepEqual(
    draft.shots.map((shot) => shot.id),
    Object.values(ATUAN_SHOT_IDS),
  )
  assert.equal(draft.persona.personality.length > 0, true)
  assert.equal(draft.persona.boundaries.length, 4)
  assert.equal(draft.expressions.length, 9)
  assert.equal(draft.poses.length, 6)
  assert.equal(new Set([...draft.expressions, ...draft.poses].map((item) => item.id)).size, 15)
  assert.ok(draft.palette.some((color) => color.role === 'accent'))
  assert.match(buildCharacterTextProfile(draft), /性格：/)
  assert.deepEqual(validateDraft(draft, 8), [])
})

test('阿团镜头使用 full 模式，构建结果互不共享引用', () => {
  const first = buildAtuanDraft()
  for (const shot of first.shots) {
    assert.equal(shot.promptMode, 'full')
    assert.equal(shot.negativePrompt, null)
    assert.ok(shot.prompt.length > 0)
    assert.ok(shot.prompt.length <= 4000)
  }

  first.shots[0].purpose = '被修改'
  first.palette[0].hex = '#000000'
  const second = buildAtuanDraft()
  assert.notEqual(second.shots[0].purpose, '被修改')
  assert.notEqual(second.palette[0].hex, '#000000')
  assert.equal(ATUAN_SHOTS[0]?.purpose, '封面 / 主视觉')
})
