import assert from 'node:assert/strict'
import test from 'node:test'
import {
  characterAssetImageRefs,
  createCharacterAsset,
  createEmptyPersona,
  inferColorRole,
  remapCharacterAssetImages,
} from './assets.ts'

test('空 persona 每次返回独立数组', () => {
  const first = createEmptyPersona()
  const second = createEmptyPersona()
  first.boundaries.push('不卖萌')
  assert.deepEqual(second.boundaries, [])
})

test('旧色板按部位名称推断角色', () => {
  assert.equal(inferColorRole('点缀'), 'accent')
  assert.equal(inferColorRole('高光'), 'accent')
  assert.equal(inferColorRole('阴影'), 'secondary')
  assert.equal(inferColorRole('暗部'), 'secondary')
  assert.equal(inferColorRole('头发'), 'primary')
})

test('新资产槽位补 id 和默认名称', () => {
  const expression = createCharacterAsset('expression')
  const pose = createCharacterAsset('pose', { name: '  趴桌  ', description: '  脸贴手臂  ' })

  assert.ok(expression.id)
  assert.equal(expression.name, '新表情')
  assert.equal(expression.imageId, null)
  assert.equal(pose.name, '趴桌')
  assert.equal(pose.description, '脸贴手臂')
})

test('imageId 映射能区分表情和动作', () => {
  const refs = characterAssetImageRefs({
    expressions: [{ id: 'e1', name: '无语', description: '', imageId: 'img-1' }],
    poses: [{ id: 'p1', name: '趴桌', description: '', imageId: 'img-2' }],
  })

  assert.deepEqual(refs.get('img-1'), { kind: 'expression', assetId: 'e1' })
  assert.deepEqual(refs.get('img-2'), { kind: 'pose', assetId: 'p1' })
})

test('重映射槽位图时保留 id 并清掉找不到的图', () => {
  const assets = remapCharacterAssetImages(
    [
      { id: 'e1', name: '无语', description: '', imageId: 'old-1' },
      { id: 'e2', name: '震惊', description: '', imageId: 'missing' },
    ],
    new Map([['old-1', 'new-1']]),
  )

  assert.equal(assets[0].imageId, 'new-1')
  assert.equal(assets[0].id, 'e1')
  assert.equal(assets[1].imageId, null)
})
