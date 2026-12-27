import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareAndSaveSourceImage } from './sourceImage.ts'

const prepared = {
  id: 'img-1',
  blob: new Blob(['x'], { type: 'image/png' }),
  mime: 'image/png',
  width: 100,
  height: 120,
}

function baseInput(overrides = {}) {
  return {
    file: {},
    role: 'design',
    projectId: 'project-a',
    epoch: 1,
    mode: 'listing',
    isCurrent: () => true,
    prepare: async () => prepared,
    toDataUrl: async () => 'data:image/png;base64,AA==',
    save: async () => {},
    deleteImage: async () => {},
    ...overrides,
  }
}

test('prepareAndSaveSourceImage does not save when project changes during prepare', async () => {
  let current = true
  let saves = 0
  const deleted = []
  const result = await prepareAndSaveSourceImage(
    baseInput({
      prepare: async () => {
        current = false
        return prepared
      },
      isCurrent: () => current,
      save: async () => {
        saves += 1
      },
      deleteImage: async (id) => deleted.push(id),
    }),
  )
  assert.equal(result, null)
  assert.equal(saves, 0)
  assert.deepEqual(deleted, [])
})

test('prepareAndSaveSourceImage deletes the saved image when project changes during save', async () => {
  let current = true
  const deleted = []
  const result = await prepareAndSaveSourceImage(
    baseInput({
      isCurrent: () => current,
      save: async () => {
        current = false
      },
      deleteImage: async (id) => deleted.push(id),
    }),
  )
  assert.equal(result, null)
  assert.deepEqual(deleted, ['img-1'])
})

test('prepareAndSaveSourceImage returns saved image fields for the current project', async () => {
  const savedRecords = []
  const result = await prepareAndSaveSourceImage(
    baseInput({
      save: async (record) => savedRecords.push(record),
    }),
  )
  assert.deepEqual(result, {
    id: 'img-1',
    dataUrl: 'data:image/png;base64,AA==',
    width: 100,
    height: 120,
  })
  assert.equal(savedRecords[0]?.projectId, 'project-a')
  assert.equal(savedRecords[0]?.role, 'design')
})
