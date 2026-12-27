import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyConceptToSpec,
  conceptCode,
  parseNailConcept,
  parseNailConceptBatch,
  sanitizeNailConcept,
} from './concept.ts'
import { createNailDraft } from './plan.ts'

function rawConcept(overrides = {}) {
  return {
    name: 'Aurora Chrome French',
    shape: 'coffin',
    length: 'long',
    sizeSystem: 'M',
    palette: 'Milky white #F3E7D3, chrome silver #C9CED6, dusty rose #D8A7A7',
    style: 'Glossy chrome French with modern editorial finish',
    decorations: '2mm champagne rhinestones x3 at cuticle arc on accent nails',
    notes: 'A sharp chrome French set with an aurora accent nail.',
    designPrompt:
      'A high-shine almond-neutral base with thin chrome French tips and aurora accent nails. Ring finger carries a cluster of three rhinestones at the cuticle; other nails stay clean and minimal.',
    fingers: [
      {
        finger: 'Thumb',
        detail:
          'Milky white #F3E7D3 jelly base, glossy finish, solid technique, no motif, 2mm champagne rhinestones x3 at cuticle arc.',
      },
      {
        finger: 'Index',
        detail: 'Milky white #F3E7D3 base, glossy finish, thin chrome French tip 2mm, no motif, no hardware.',
      },
      {
        finger: 'Middle',
        detail: 'Milky white #F3E7D3 base, glossy finish, solid technique, no motif, no hardware.',
      },
      {
        finger: 'Ring',
        detail:
          'Dusty rose #D8A7A7 base, aurora finish, ombre technique, star motif, 2mm champagne rhinestones x3 at cuticle arc.',
      },
      {
        finger: 'Pinky',
        detail: 'Milky white #F3E7D3 base, glossy finish, solid technique, no motif, no hardware.',
      },
    ],
    copy: {
      title: 'Chrome French Press-On Nails',
      description: 'Glossy milky white French tips with chrome edge and a dusty rose aurora accent.',
      tags: ['#PressOnNails', 'chrome nails', 'press on nails', 'french nails'],
    },
    ...overrides,
  }
}

test('parseNailConcept parses English JSON, cleans tags and locks shared spec', () => {
  const raw = `\`\`\`json\n${JSON.stringify(rawConcept())}\n\`\`\``
  const concept = parseNailConcept(raw, { shape: 'almond', length: 'medium', sizeSystem: 'S' })
  assert.equal(concept.name, 'Aurora Chrome French')
  assert.equal(concept.shape, 'almond')
  assert.equal(concept.length, 'medium')
  assert.equal(concept.sizeSystem, 'S')
  assert.equal(concept.fingers.length, 5)
  assert.equal(concept.fingers[0].finger, 'Thumb')
  assert.equal(concept.copy.tags.length, 4)
  assert.deepEqual(concept.copy.tags, ['pressonnails', 'chrome nails', 'press on nails', 'french nails'])
  assert.match(concept.code, /^NC-[0-9a-f]{16}$/)
  assert.equal(conceptCode(concept), concept.code)
})

test('parseNailConcept falls back invalid enums and rejects missing or reordered fingers', () => {
  const fallback = parseNailConcept(JSON.stringify(rawConcept({ shape: 'bad', length: 'bad', sizeSystem: 'bad' })))
  assert.equal(fallback.shape, 'almond')
  assert.equal(fallback.length, 'medium')
  assert.equal(fallback.sizeSystem, 'S')

  assert.throws(
    () => parseNailConcept(JSON.stringify(rawConcept({ fingers: rawConcept().fingers.slice(0, 4) }))),
    /fingers/,
  )
  const swapped = rawConcept()
  swapped.fingers = [swapped.fingers[1], swapped.fingers[0], ...swapped.fingers.slice(2)]
  assert.throws(() => parseNailConcept(JSON.stringify(swapped)), /Thumb/)
  assert.throws(
    () => parseNailConcept(JSON.stringify(rawConcept({ copy: { ...rawConcept().copy, title: '' } }))),
    /copy\.title/,
  )
  assert.throws(() => parseNailConcept('{"name":"only name"}'), /palette/)
})

test('parseNailConceptBatch requires exact count and unique codes and names', () => {
  const first = rawConcept()
  const second = rawConcept({
    name: 'Midnight Cat-Eye',
    palette: 'Midnight blue #1F2A44, cool silver #C9CED6',
    style: 'Magnetic cat-eye silk finish',
    designPrompt: 'Deep midnight blue cat-eye with a silver magnetic band and minimal tips.',
    fingers: rawConcept().fingers.map((finger, index) => ({
      finger: finger.finger,
      detail: `${index === 0 ? 'Midnight blue #1F2A44 magnetic cat-eye' : 'Midnight blue #1F2A44'} nail, glossy finish, cat-eye technique, no motif, no hardware.`,
    })),
    copy: {
      title: 'Midnight Cat-Eye Nails',
      description: 'Deep blue magnetic cat-eye press-ons.',
      tags: ['cat eye', 'blue nails', 'press on nails'],
    },
  })
  const parsed = parseNailConceptBatch(JSON.stringify({ designs: [first, second] }), 2)
  assert.equal(parsed.length, 2)
  assert.notEqual(parsed[0].code, parsed[1].code)

  assert.throws(() => parseNailConceptBatch(JSON.stringify({ designs: [first] }), 2), /正好 2 款/)
  assert.throws(() => parseNailConceptBatch(JSON.stringify({ designs: [first, rawConcept()] }), 2), /重复/)
  const sameName = { ...second, name: first.name }
  assert.throws(() => parseNailConceptBatch(JSON.stringify({ designs: [first, sameName] }), 2), /重复/)
})

test('conceptCode is stable across case/whitespace and ignores copy changes', () => {
  const base = parseNailConcept(JSON.stringify(rawConcept()))
  const copyChanged = parseNailConcept(
    JSON.stringify(rawConcept({ copy: { ...rawConcept().copy, title: 'Another Title', tags: ['new tag'] } })),
  )
  assert.equal(base.code, copyChanged.code)
  const spaced = parseNailConcept(
    JSON.stringify(rawConcept({ palette: '  MILKY   WHITE #F3E7D3, chrome silver #C9CED6, dusty rose #D8A7A7 ' })),
  )
  assert.equal(base.code, spaced.code)
  const recolored = parseNailConcept(
    JSON.stringify(rawConcept({ palette: 'Cherry red #A82332, chrome silver #C9CED6' })),
  )
  assert.notEqual(base.code, recolored.code)
})

test('sanitizeNailConcept round-trips valid concepts and rejects broken ones', () => {
  const concept = parseNailConcept(JSON.stringify(rawConcept()))
  assert.deepEqual(sanitizeNailConcept(JSON.parse(JSON.stringify(concept))), concept)
  assert.equal(sanitizeNailConcept({ ...concept, fingers: concept.fingers.slice(1) }), null)
  assert.equal(sanitizeNailConcept({ ...concept, name: '' }), null)
  assert.equal(sanitizeNailConcept(null), null)
})

test('applyConceptToSpec writes English defaults into editable spec and draft', () => {
  const concept = parseNailConcept(JSON.stringify(rawConcept()))
  const draft = createNailDraft('listing', {
    name: concept.name,
    spec: applyConceptToSpec(createNailDraft('listing').spec, concept),
    designPrompt: concept.designPrompt,
    copy: concept.copy,
    concept,
  })
  assert.equal(draft.name, 'Aurora Chrome French')
  assert.equal(draft.spec.shape, 'coffin')
  assert.equal(draft.spec.length, 'long')
  assert.equal(draft.spec.sizeSystem, 'M')
  assert.equal(draft.spec.palette, concept.palette)
  assert.equal(draft.spec.style, concept.style)
  assert.equal(draft.spec.decorations, concept.decorations)
  assert.equal(draft.spec.notes, concept.notes)
  assert.equal(draft.designPrompt, concept.designPrompt)
  assert.deepEqual(draft.copy, concept.copy)
  assert.equal(draft.concept?.code, concept.code)
})
