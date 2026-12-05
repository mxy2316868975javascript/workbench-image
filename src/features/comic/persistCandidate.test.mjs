import assert from 'node:assert/strict'
import test from 'node:test'
import { persistComicImage } from './persistCandidate.ts'

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test('data URL images are written with prompt metadata', async () => {
  let written = null
  const result = await persistComicImage(
    {
      projectId: 'project-1',
      pageId: 'page-1',
      slot: 0,
      kind: 'candidate',
      source: PNG,
      prompt: 'scene',
      negativePrompt: 'blur',
      seed: 7,
    },
    {
      write: async (record) => {
        written = record
      },
    },
  )

  assert.equal(result.ok, true)
  assert.equal(written?.projectId, 'project-1')
  assert.equal(written?.pageId, 'page-1')
  assert.equal(written?.slot, 0)
  assert.equal(written?.kind, 'candidate')
  assert.equal(written?.prompt, 'scene')
  assert.equal(written?.negativePrompt, 'blur')
  assert.equal(written?.seed, 7)
  assert.equal(written?.mime, 'image/png')
  assert.ok(written?.blob instanceof Blob)
})

test('quota errors are returned without retrying the write', async () => {
  let attempts = 0
  const result = await persistComicImage(
    { projectId: 'p', kind: 'candidate', source: PNG },
    {
      write: async () => {
        attempts += 1
        throw new DOMException('full', 'QuotaExceededError')
      },
    },
  )

  assert.equal(result.ok, false)
  assert.equal(result.code, 'quota')
  assert.match(result.message, /空间不足/)
  assert.equal(attempts, 1)
})

test('transient write failures are retried once', async () => {
  let attempts = 0
  const result = await persistComicImage(
    { projectId: 'p', kind: 'candidate', source: PNG },
    {
      write: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('temporary')
      },
    },
  )

  assert.equal(result.ok, true)
  assert.equal(attempts, 2)
})

test('remote URLs are downloaded before writing', async () => {
  let written = null
  const result = await persistComicImage(
    { projectId: 'p', kind: 'candidate', source: 'https://example.com/a.png' },
    {
      download: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
      write: async (record) => {
        written = record
      },
    },
  )

  assert.equal(result.ok, true)
  assert.equal(written?.mime, 'image/png')
})

test('failed downloads and invalid sources keep explicit error codes', async () => {
  const download = await persistComicImage(
    { projectId: 'p', kind: 'candidate', source: 'https://example.com/a.png' },
    {
      download: async () => {
        throw new Error('CORS')
      },
    },
  )
  assert.equal(download.ok, false)
  assert.equal(download.code, 'download')
  assert.match(download.message, /b64_json/)

  const invalid = await persistComicImage({ projectId: 'p', kind: 'candidate', source: 'file:///tmp/a.png' })
  assert.equal(invalid.ok, false)
  assert.equal(invalid.code, 'invalid')
})
