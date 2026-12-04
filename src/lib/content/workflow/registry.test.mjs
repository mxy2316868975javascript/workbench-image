import assert from 'node:assert/strict'
import test from 'node:test'
import { createNodeRegistry, getExecutor, registerExecutor } from './registry.ts'

function executor(type, summary = type) {
  return {
    type,
    async run() {
      return { status: 'success', summary }
    },
  }
}

test('createNodeRegistry starts empty and accepts initial executors', () => {
  const empty = createNodeRegistry()
  assert.equal(empty.size, 0)
  assert.equal(getExecutor(empty, 'start'), undefined)

  const start = executor('start')
  const registry = createNodeRegistry([start])
  assert.equal(getExecutor(registry, 'start'), start)
  assert.equal(registry.size, 1)
})

test('registerExecutor adds and returns the same registry', () => {
  const registry = createNodeRegistry()
  const start = executor('start')
  assert.equal(registerExecutor(registry, start), registry)
  assert.equal(getExecutor(registry, 'start'), start)
  assert.equal(getExecutor(registry, 'end'), undefined)
})

test('registerExecutor lets the integration layer replace an executor', () => {
  const registry = createNodeRegistry([executor('llm', 'old')])
  const replacement = executor('llm', 'new')
  registerExecutor(registry, replacement)
  assert.equal(getExecutor(registry, 'llm'), replacement)
  assert.equal(registry.size, 1)
})

test('registerExecutor rejects malformed executors', () => {
  const registry = createNodeRegistry()
  assert.throws(() => registerExecutor(registry, { type: 'start' }), /type 和 run/)
  assert.throws(() => registerExecutor(registry, { run: async () => ({ status: 'success' }) }), /type 和 run/)
})
