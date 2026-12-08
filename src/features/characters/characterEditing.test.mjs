import assert from 'node:assert/strict'
import test from 'node:test'
import { characterChanges } from './characterEditing.ts'

const shot = { id: 'one', purpose: 'portrait', role: 'cover', size: '1024x1536', prompt: 'turn left' }
const draft = { name: 'Goose', palette: [{ id: 'p1', name: 'body', hex: '#ffffff' }], shots: [shot] }
const images = { coverChanged: false, added: 0, removed: 0 }

test('reverting changes and regenerating UI-only row IDs is clean', () => {
  const restored = { ...draft, palette: [{ ...draft.palette[0], id: 'p2' }], shots: [{ ...shot, id: 'two' }] }
  assert.deepEqual(characterChanges(draft, restored, images), [])
})

test('reports actual profile, shot, cover and reference edits separately', () => {
  const next = { ...draft, name: 'Duck', shots: [{ ...shot, size: '768x1024' }] }
  assert.deepEqual(characterChanges(draft, next, { coverChanged: true, added: 2, removed: 1 }), [
    '角色设定已修改',
    '镜头已修改',
    '封面已修改',
    '新增 2 张参考图',
    '移除 1 张参考图',
  ])
})

test('prompt mode, negative prompt, seed and candidate count are tracked as shot edits', () => {
  const next = {
    ...draft,
    shots: [
      {
        ...shot,
        promptMode: 'full',
        negativePrompt: '',
        seed: 7,
        candidateCount: 2,
      },
    ],
  }
  assert.deepEqual(characterChanges(draft, next, images), ['镜头已修改'])
})

test('palette role and persona changes count as profile edits', () => {
  const withRole = {
    ...draft,
    palette: [{ ...draft.palette[0], role: 'accent' }],
  }
  assert.deepEqual(characterChanges(draft, withRole, images), ['角色设定已修改'])

  const withPersona = {
    ...draft,
    persona: { personality: '嘴硬心软', voice: '', background: '', boundaries: [] },
  }
  assert.deepEqual(characterChanges(draft, withPersona, images), ['角色设定已修改'])
})

test('expression/pose and image changes count as profile edits', () => {
  const withAssets = {
    ...draft,
    expressions: [{ id: 'e1', name: '无语', description: '', imageId: null }],
  }
  assert.deepEqual(characterChanges(draft, withAssets, images), ['角色设定已修改'])

  const withImage = {
    ...withAssets,
    expressions: [{ ...withAssets.expressions[0], imageId: 'img-1' }],
  }
  assert.deepEqual(characterChanges(withAssets, withImage, images), ['角色设定已修改'])
})
