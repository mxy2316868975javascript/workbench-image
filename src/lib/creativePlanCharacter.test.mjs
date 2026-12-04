import assert from 'node:assert/strict'
import test from 'node:test'
import { castFromCharacterCard, characterReferenceIds } from './creativePlanCharacter.ts'

function card(overrides = {}) {
  return {
    id: 'card-1',
    name: '小道士',
    nameLower: '小道士',
    species: '人类',
    proportion: '七头身',
    face: '圆脸',
    palette: [],
    outfit: '蓝色补丁道袍',
    markers: '葫芦、蒲扇',
    lineStyle: '粗描边',
    style: '秋日水彩',
    locks: ['蓝色道袍'],
    flexible: '表情',
    notes: '',
    tags: [],
    shots: [],
    generation: {
      negativePrompt: '',
      seedMode: 'random',
      seed: null,
      consistency: { mode: 'off', threshold: 0, maxRetries: 0 },
    },
    coverImageId: 'cover-1',
    referenceImageIds: ['ref-1', 'ref-2', 'ref-3'],
    favorite: false,
    archived: 0,
    revision: 1,
    schemaVersion: 4,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

test('cover image comes first and references are capped at two', () => {
  assert.deepEqual(characterReferenceIds(card()), ['cover-1', 'ref-1'])
})

test('falls back to references when cover is missing', () => {
  assert.deepEqual(characterReferenceIds(card({ coverImageId: null })), ['ref-1', 'ref-2'])
})

test('cast keeps the card id, name and prompt snapshot', () => {
  const cast = castFromCharacterCard(card(), 'cast-1')
  assert.equal(cast.id, 'cast-1')
  assert.equal(cast.cardId, 'card-1')
  assert.equal(cast.name, '小道士')
  assert.match(cast.description, /服装：蓝色补丁道袍/)
  assert.deepEqual(cast.referenceIds, ['cover-1', 'ref-1'])
})
