import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeRelayTarget, resolveRelayPath } from './relay-path.mjs'

const PREFIX = '/api/relay-text'
const CHAT = '/api/relay-text/v1/chat/completions'

test('target without /v1 keeps the request /v1 prefix', () => {
  assert.equal(resolveRelayPath('https://opencode.ai/zen/go', CHAT, PREFIX), '/v1/chat/completions')
})

test('target with /v1 drops the duplicate prefix', () => {
  assert.equal(resolveRelayPath('https://opencode.ai/zen/go/v1', CHAT, PREFIX), '/chat/completions')
})

test('target with trailing slash is normalized', () => {
  assert.equal(normalizeRelayTarget('https://opencode.ai/zen/go/v1/'), 'https://opencode.ai/zen/go/v1')
})

test('non-v1 paths are untouched', () => {
  assert.equal(resolveRelayPath('https://api.openai.com/v1', '/api/relay-text/models', PREFIX), '/models')
})

test('query strings survive the rewrite', () => {
  assert.equal(
    resolveRelayPath('https://opencode.ai/zen/go/v1', '/api/relay-text/v1/models?limit=10', PREFIX),
    '/models?limit=10',
  )
})
