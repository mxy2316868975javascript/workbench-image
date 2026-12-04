import assert from 'node:assert/strict'
import test from 'node:test'
import { createContentPost } from './factory.ts'
import { canTransition, markPostEdited, nextPostStatus, POST_STATUS_FLOW, transitionPost } from './state.ts'

test('POST_STATUS_FLOW follows the production order', () => {
  assert.deepEqual(POST_STATUS_FLOW, [
    'draft',
    'script_ready',
    'planned',
    'spec_ready',
    'rendered',
    'qa_pending',
    'approved',
    'exported',
  ])
})

test('nextPostStatus returns the next production state', () => {
  assert.equal(nextPostStatus('draft'), 'script_ready')
  assert.equal(nextPostStatus('script_ready'), 'planned')
  assert.equal(nextPostStatus('planned'), 'spec_ready')
  assert.equal(nextPostStatus('spec_ready'), 'rendered')
  assert.equal(nextPostStatus('rendered'), 'qa_pending')
  assert.equal(nextPostStatus('qa_pending'), 'approved')
  assert.equal(nextPostStatus('approved'), 'exported')
  assert.equal(nextPostStatus('exported'), null)
  assert.equal(nextPostStatus('blocked'), null)
})

test('canTransition accepts adjacent steps, blocked in/out and QA rollback', () => {
  assert.equal(canTransition('draft', 'script_ready'), true)
  assert.equal(canTransition('qa_pending', 'approved'), true)
  assert.equal(canTransition('approved', 'exported'), true)
  assert.equal(canTransition('draft', 'planned'), false)
  assert.equal(canTransition('rendered', 'approved'), false)
  assert.equal(canTransition('approved', 'qa_pending'), true)
  assert.equal(canTransition('exported', 'qa_pending'), true)
  assert.equal(canTransition('exported', 'approved'), false)
  assert.equal(canTransition('draft', 'blocked'), true)
  assert.equal(canTransition('blocked', 'draft'), true)
  assert.equal(canTransition('blocked', 'blocked'), true)
  assert.equal(canTransition('draft', 'draft'), true)
})

test('transitionPost updates status and updatedAt', () => {
  const post = createContentPost({ id: 'post-a', now: 10 })
  const next = transitionPost(post, 'script_ready', 20)
  assert.equal(next.status, 'script_ready')
  assert.equal(next.updatedAt, 20)
  assert.equal(next.version, post.version)
  assert.equal(post.status, 'draft')
})

test('transitionPost returns the same object for a no-op transition', () => {
  const post = createContentPost({ id: 'post-a', now: 10 })
  assert.equal(transitionPost(post, 'draft', 20), post)
})

test('transitionPost rejects illegal transitions', () => {
  const post = createContentPost({ id: 'post-a', now: 10 })
  assert.throws(() => transitionPost(post, 'approved', 20), /不能从 draft 迁移到 approved/)
})

test('transitionPost allows blocked and recovery', () => {
  const post = createContentPost({ id: 'post-a', now: 10 })
  const blocked = transitionPost(post, 'blocked', 11)
  assert.equal(blocked.status, 'blocked')
  const recovered = transitionPost(blocked, 'script_ready', 12)
  assert.equal(recovered.status, 'script_ready')
})

test('markPostEdited bumps version and rolls approved content back to QA', () => {
  const post = { ...createContentPost({ id: 'post-a', now: 10 }), status: 'approved', version: 3 }
  const edited = markPostEdited(post, 30)
  assert.equal(edited.status, 'qa_pending')
  assert.equal(edited.version, 4)
  assert.equal(edited.updatedAt, 30)
  assert.equal(post.status, 'approved')
  assert.equal(post.version, 3)
})

test('markPostEdited rolls exported content back to QA', () => {
  const post = { ...createContentPost({ id: 'post-a', now: 10 }), status: 'exported', version: 1 }
  assert.equal(markPostEdited(post, 30).status, 'qa_pending')
})

test('markPostEdited keeps earlier statuses but still bumps version', () => {
  const post = createContentPost({ id: 'post-a', now: 10 })
  const edited = markPostEdited(post, 30)
  assert.equal(edited.status, 'draft')
  assert.equal(edited.version, 2)
  assert.equal(edited.updatedAt, 30)
})
