import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../../errors.ts'
import { createContentPost } from '../domain/factory.ts'
import { createDefaultNodeRegistry, startExecutor } from './executors/defaults.ts'
import { createNodeRegistry, registerExecutor } from './registry.ts'
import {
  applyWorkflowEvent,
  confirmNode,
  createWorkflowRun,
  nextNodeId,
  RUN_INTERRUPTED_MESSAGE,
  retryNode,
  runNextNode,
  sanitizeWorkflowRun,
} from './runner.ts'

function node(id, type, config = {}) {
  return { id, type, title: id, description: '', config, position: { x: 0, y: 0 } }
}

function edge(source, target) {
  return { id: `e-${source}-${target}`, source, target, sourceHandle: null, targetHandle: null }
}

function createDefinition({ scriptConfig = {}, scriptType = 'llm', middleId = 'script' } = {}) {
  return {
    id: 'workflow-test',
    name: '测试工作流',
    version: 3,
    schemaVersion: 1,
    status: 'approved',
    license: 'owned',
    workspaceId: 'local',
    createdBy: 'local',
    updatedBy: 'local',
    visibility: 'private',
    inputs: [],
    outputs: [],
    nodes: [node('start', 'start'), node(middleId, scriptType, scriptConfig), node('end', 'end')],
    edges: [edge('start', middleId), edge(middleId, 'end')],
    createdAt: 0,
    updatedAt: 0,
  }
}

function createPost() {
  return createContentPost({ id: 'post-a', pageId: 'page-a', title: '测试标题', now: 1 })
}

function fakeExecutor(type, result = { status: 'success', summary: `${type} 完成` }, onRun) {
  return {
    type,
    async run(nodeValue, context) {
      if (onRun) await onRun(nodeValue, context)
      return typeof result === 'function' ? result(nodeValue, context) : result
    },
  }
}

test('createWorkflowRun initializes every node as idle', () => {
  const definition = createDefinition()
  const run = createWorkflowRun({ postId: 'post-a', definition, id: 'run-a', now: 100 })
  assert.equal(run.id, 'run-a')
  assert.equal(run.postId, 'post-a')
  assert.equal(run.workflowId, 'workflow-test')
  assert.equal(run.workflowVersion, 3)
  assert.equal(run.status, 'idle')
  assert.equal(run.currentNodeId, null)
  assert.equal(run.startedAt, null)
  assert.equal(run.startedAt, null)
  assert.equal(run.createdAt, 100)
  assert.equal(run.updatedAt, 100)
  assert.deepEqual(Object.keys(run.nodeStates), ['start', 'script', 'end'])
  for (const state of Object.values(run.nodeStates)) {
    assert.equal(state.status, 'idle')
    assert.equal(state.startedAt, null)
    assert.equal(state.finishedAt, null)
    assert.equal(state.error, null)
    assert.equal(state.output, null)
  }
})

test('createWorkflowRun requires a post id', () => {
  assert.throws(() => createWorkflowRun({ postId: '  ', definition: createDefinition() }), /postId/)
})

test('nextNodeId follows the linear edge order', () => {
  const definition = createDefinition()
  assert.equal(nextNodeId(definition, null), 'start')
  assert.equal(nextNodeId(definition, 'start'), 'script')
  assert.equal(nextNodeId(definition, 'script'), 'end')
  assert.equal(nextNodeId(definition, 'end'), null)
})

test('nextNodeId falls back to the first root when there is no start node', () => {
  const definition = {
    ...createDefinition(),
    nodes: [node('a', 'tool'), node('b', 'end')],
    edges: [edge('a', 'b')],
  }
  assert.equal(nextNodeId(definition, null), 'a')
})

test('applyWorkflowEvent moves node and run states without mutating input', () => {
  const definition = createDefinition()
  const initial = createWorkflowRun({ postId: 'post-a', definition, now: 100 })

  const running = applyWorkflowEvent(initial, { type: 'node/start', nodeId: 'script', at: 110 })
  assert.equal(running.status, 'running')
  assert.equal(running.startedAt, 110)
  assert.equal(running.currentNodeId, 'script')
  assert.equal(running.nodeStates.script.status, 'running')
  assert.equal(running.nodeStates.script.startedAt, 110)
  assert.equal(initial.nodeStates.script.status, 'idle')

  const progress = applyWorkflowEvent(running, {
    type: 'node/progress',
    nodeId: 'script',
    progress: { done: 2, total: 4 },
    at: 120,
  })
  assert.equal(progress.nodeStates.script.status, 'running')
  assert.equal(progress.nodeStates.script.summary, '2/4')

  const waiting = applyWorkflowEvent(progress, {
    type: 'node/waiting_human',
    nodeId: 'script',
    summary: '等待确认剧本',
    at: 130,
  })
  assert.equal(waiting.status, 'waiting_human')
  assert.equal(waiting.nodeStates.script.status, 'waiting_human')
  assert.equal(waiting.nodeStates.script.finishedAt, null)

  const success = applyWorkflowEvent(waiting, {
    type: 'node/success',
    nodeId: 'script',
    summary: '已确认',
    output: { text: 'ok' },
    at: 140,
  })
  assert.equal(success.status, 'running')
  assert.equal(success.nodeStates.script.status, 'success')
  assert.equal(success.nodeStates.script.finishedAt, 140)
  assert.deepEqual(success.nodeStates.script.output, { text: 'ok' })

  const done = applyWorkflowEvent(success, { type: 'run/done', at: 150 })
  assert.equal(done.status, 'success')
  assert.equal(done.finishedAt, 150)
  assert.equal(done.currentNodeId, null)
})

test('applyWorkflowEvent records node errors and run errors', () => {
  const definition = createDefinition()
  let run = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  run = applyWorkflowEvent(run, { type: 'node/start', nodeId: 'script', at: 2 })
  run = applyWorkflowEvent(run, { type: 'node/error', nodeId: 'script', message: '模型超时', at: 3 })
  assert.equal(run.status, 'error')
  assert.equal(run.error, '模型超时')
  assert.equal(run.finishedAt, 3)
  assert.equal(run.currentNodeId, 'script')
  assert.equal(run.nodeStates.script.status, 'error')
  assert.equal(run.nodeStates.script.error, '模型超时')

  const runError = applyWorkflowEvent(createWorkflowRun({ postId: 'post-a', definition, now: 1 }), {
    type: 'run/error',
    message: '工作流失败',
    at: 4,
  })
  assert.equal(runError.status, 'error')
  assert.equal(runError.error, '工作流失败')
})

test('applyWorkflowEvent supports warning and skipped nodes', () => {
  const definition = createDefinition()
  const base = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  const warning = applyWorkflowEvent(base, {
    type: 'node/warning',
    nodeId: 'script',
    summary: '部分字段为空',
    at: 2,
  })
  assert.equal(warning.nodeStates.script.status, 'warning')
  assert.equal(warning.nodeStates.script.finishedAt, 2)
  assert.equal(warning.status, 'running')

  const skipped = applyWorkflowEvent(warning, {
    type: 'node/skipped',
    nodeId: 'end',
    summary: '无需执行',
    at: 3,
  })
  assert.equal(skipped.nodeStates.end.status, 'skipped')
  assert.equal(skipped.nodeStates.end.finishedAt, 3)
})

test('runNextNode executes exactly one node per call and finalizes at the end', async () => {
  const definition = createDefinition()
  const post = createPost()
  const registry = createNodeRegistry([
    startExecutor,
    fakeExecutor('llm'),
    fakeExecutor('end', { status: 'success', summary: '工作流已完成' }),
  ])
  const initial = createWorkflowRun({ postId: post.id, definition, now: 100 })

  const first = await runNextNode({ definition, run: initial, post, registry, now: () => 200 })
  assert.equal(first.nodeId, 'start')
  assert.equal(first.run.currentNodeId, 'start')
  assert.equal(first.run.nodeStates.start.status, 'success')
  assert.equal(first.run.nodeStates.script.status, 'idle')
  assert.equal(first.run.status, 'idle')
  assert.deepEqual(
    first.events.map((event) => event.type),
    ['node/start', 'node/success'],
  )

  const second = await runNextNode({ definition, run: first.run, post: first.post, registry, now: () => 300 })
  assert.equal(second.nodeId, 'script')
  assert.equal(second.run.nodeStates.script.status, 'success')
  assert.equal(second.run.nodeStates.end.status, 'idle')

  const third = await runNextNode({ definition, run: second.run, post: second.post, registry, now: () => 400 })
  assert.equal(third.nodeId, 'end')
  assert.equal(third.run.status, 'success')
  assert.equal(third.run.currentNodeId, null)
  assert.equal(third.run.finishedAt, 400)
  assert.ok(third.events.some((event) => event.type === 'run/done'))

  const again = await runNextNode({ definition, run: third.run, post: third.post, registry, now: () => 500 })
  assert.equal(again.nodeId, null)
  assert.deepEqual(again.events, [])
  assert.equal(again.run, third.run)
})

test('human gate pauses after a successful node and resumes after confirm', async () => {
  const definition = createDefinition({ scriptConfig: { humanGate: true } })
  const post = createPost()
  const registry = createNodeRegistry([startExecutor, fakeExecutor('llm'), fakeExecutor('end')])

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const gated = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })
  assert.equal(gated.nodeId, 'script')
  assert.equal(gated.result.status, 'success')
  assert.equal(gated.run.status, 'waiting_human')
  assert.equal(gated.run.nodeStates.script.status, 'waiting_human')
  assert.equal(gated.events.at(-1).type, 'node/waiting_human')

  const blocked = await runNextNode({ definition, run: gated.run, post: gated.post, registry, now: () => 4 })
  assert.equal(blocked.nodeId, null)
  assert.deepEqual(blocked.events, [])
  assert.equal(blocked.run, gated.run)

  const confirmed = confirmNode(gated.run, 'script', 5)
  assert.equal(confirmed.status, 'idle')
  assert.equal(confirmed.nodeStates.script.status, 'success')
  assert.equal(confirmed.nodeStates.script.finishedAt, 5)

  const finished = await runNextNode({
    definition,
    run: confirmed,
    post: gated.post,
    registry,
    now: () => 6,
  })
  assert.equal(finished.nodeId, 'end')
  assert.equal(finished.run.status, 'success')
})

test('human node pauses and can resume through confirmNode', async () => {
  const definition = createDefinition({ middleId: 'qa', scriptType: 'human' })
  const post = createPost()
  const registry = createDefaultNodeRegistry()

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const waiting = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })
  assert.equal(waiting.run.status, 'waiting_human')
  assert.equal(waiting.run.nodeStates.qa.status, 'waiting_human')
  assert.equal(waiting.result.status, 'waiting_human')

  const confirmed = confirmNode(waiting.run, 'qa', 4)
  const finished = await runNextNode({
    definition,
    run: confirmed,
    post: waiting.post,
    registry,
    now: () => 5,
  })
  assert.equal(finished.nodeId, 'end')
  assert.equal(finished.run.status, 'success')
})

test('confirmNode rejects nodes that are not waiting for a human', () => {
  const definition = createDefinition()
  const run = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  assert.throws(() => confirmNode(run, 'script', 2), /未在等待人工确认/)
  assert.throws(() => confirmNode(run, 'missing', 2), /节点不存在/)
})

test('unregistered LLM executor returns an explicit error instead of success', async () => {
  const definition = createDefinition()
  const post = createPost()
  const registry = createNodeRegistry([startExecutor, fakeExecutor('end')])

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const failed = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })

  assert.equal(failed.nodeId, 'script')
  assert.equal(failed.result.status, 'error')
  assert.match(failed.result.error, /LLM executor 未注册/)
  assert.equal(failed.run.status, 'error')
  assert.equal(failed.run.nodeStates.script.status, 'error')
  assert.match(failed.run.nodeStates.script.error, /LLM executor 未注册/)
  assert.deepEqual(
    failed.events.map((event) => event.type),
    ['node/start', 'node/error'],
  )
  assert.ok(failed.events.every((event) => event.type !== 'node/success'))
})

test('unregistered image executor returns an explicit error', async () => {
  const definition = createDefinition({ scriptType: 'image', middleId: 'image' })
  const post = createPost()
  const registry = createDefaultNodeRegistry()

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const failed = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })
  assert.equal(failed.run.status, 'error')
  assert.match(failed.result.error, /IMAGE executor 未注册/)
})

test('node errors keep structured output for the inspector', async () => {
  const definition = createDefinition()
  const post = createPost()
  const output = {
    code: 'rate_limit',
    status: 429,
    message: '上游限流',
    detail: 'retry later',
    requestId: 'req-123',
  }
  const registry = createNodeRegistry([
    startExecutor,
    fakeExecutor('llm', { status: 'error', error: '模型调用失败', output }),
    fakeExecutor('end'),
  ])

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const failed = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })

  assert.equal(failed.run.nodeStates.script.status, 'error')
  assert.deepEqual(failed.run.nodeStates.script.output, output)
  const errorEvent = failed.events.find((event) => event.type === 'node/error')
  assert.deepEqual(errorEvent?.output, output)
})

test('thrown AppError becomes structured node error output', async () => {
  const definition = createDefinition()
  const post = createPost()
  const registry = createNodeRegistry([
    startExecutor,
    fakeExecutor('llm', () => {
      throw new AppError({
        kind: 'http',
        status: 429,
        message: '上游限流',
        detail: 'request-id=req-456',
      })
    }),
    fakeExecutor('end'),
  ])

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const failed = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })

  assert.equal(failed.run.nodeStates.script.status, 'error')
  assert.deepEqual(failed.run.nodeStates.script.output, {
    kind: 'http',
    status: 429,
    message: '上游限流',
    detail: 'request-id=req-456',
  })
})

test('retryNode resets the failed node and downstream nodes', () => {
  const definition = createDefinition()
  let run = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  run = applyWorkflowEvent(run, { type: 'node/start', nodeId: 'end', at: 2 })
  run = applyWorkflowEvent(run, { type: 'node/success', nodeId: 'end', at: 3 })
  run = applyWorkflowEvent(run, { type: 'node/start', nodeId: 'script', at: 4 })
  run = applyWorkflowEvent(run, { type: 'node/error', nodeId: 'script', message: '失败', at: 5 })

  const retried = retryNode(run, 'script', { definition, now: 6 })
  assert.equal(retried.status, 'idle')
  assert.equal(retried.currentNodeId, 'script')
  assert.equal(retried.error, null)
  assert.equal(retried.finishedAt, null)
  assert.equal(retried.nodeStates.script.status, 'idle')
  assert.equal(retried.nodeStates.script.error, null)
  assert.equal(retried.nodeStates.end.status, 'idle')
  assert.equal(retried.nodeStates.start.status, 'idle')
  assert.equal(retried.updatedAt, 6)
  assert.throws(() => retryNode(run, 'missing', { definition }), /节点不存在/)
})

test('retryNode changes nothing upstream and can rerun after registering the executor', async () => {
  const definition = createDefinition()
  const post = createPost()
  const registry = createNodeRegistry([startExecutor, fakeExecutor('end')])

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const failed = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })
  assert.equal(failed.run.status, 'error')

  registerExecutor(registry, fakeExecutor('llm', { status: 'success', summary: '剧本已生成' }))
  const retried = retryNode(failed.run, 'script', { definition, now: 4 })
  assert.equal(retried.nodeStates.start.status, 'success')

  const success = await runNextNode({
    definition,
    run: retried,
    post: failed.post,
    registry,
    now: () => 5,
  })
  assert.equal(success.nodeId, 'script')
  assert.equal(success.run.nodeStates.script.status, 'success')
  assert.equal(success.run.status, 'idle')
})

test('executor exceptions become node errors', async () => {
  const definition = createDefinition()
  const post = createPost()
  const registry = createNodeRegistry([
    startExecutor,
    fakeExecutor('llm', null, async () => {
      throw new Error('模型超时')
    }),
    fakeExecutor('end'),
  ])

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  const failed = await runNextNode({ definition, run: start.run, post: start.post, registry, now: () => 3 })
  assert.equal(failed.run.status, 'error')
  assert.equal(failed.run.nodeStates.script.error, '模型超时')
})

test('runNextNode passes save callbacks and external emit through context', async () => {
  const definition = createDefinition()
  const post = createPost()
  const saved = []
  const externalEvents = []
  const registry = createNodeRegistry([
    startExecutor,
    fakeExecutor('llm', { status: 'success', summary: '已保存' }, async (_node, context) => {
      await context.savePost({ ...context.post, caption: '保存后的正文' })
    }),
    fakeExecutor('end'),
  ])

  const start = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
    emit: (event) => externalEvents.push(event),
    savePost: async (next) => saved.push(next.caption),
  })
  const result = await runNextNode({
    definition,
    run: start.run,
    post: start.post,
    registry,
    now: () => 3,
    emit: (event) => externalEvents.push(event),
    savePost: async (next) => saved.push(next.caption),
  })
  assert.equal(result.post.caption, '保存后的正文')
  assert.deepEqual(saved, ['保存后的正文'])
  assert.deepEqual(
    externalEvents.map((event) => event.type),
    ['node/start', 'node/success', 'node/start', 'node/success'],
  )
  assert.deepEqual(
    result.events.map((event) => event.type),
    ['node/start', 'node/success'],
  )
})

test('sanitizeWorkflowRun turns a running node into the interrupted error', () => {
  const definition = createDefinition()
  let run = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  run = applyWorkflowEvent(run, { type: 'node/start', nodeId: 'script', at: 10 })

  const clean = sanitizeWorkflowRun(run, definition, 500)
  assert.equal(clean.status, 'error')
  assert.equal(clean.error, RUN_INTERRUPTED_MESSAGE)
  assert.equal(clean.finishedAt, 500)
  assert.equal(clean.currentNodeId, 'script')
  assert.equal(clean.nodeStates.script.status, 'error')
  assert.equal(clean.nodeStates.script.error, RUN_INTERRUPTED_MESSAGE)
  assert.equal(clean.nodeStates.script.finishedAt, 500)

  const again = sanitizeWorkflowRun(clean, definition, 600)
  assert.equal(again.error, RUN_INTERRUPTED_MESSAGE)
  assert.equal(again.updatedAt, 500)
  assert.equal(again.nodeStates.script.error, RUN_INTERRUPTED_MESSAGE)
})

test('sanitizeWorkflowRun turns a running run without running nodes into an error', () => {
  const definition = createDefinition()
  const run = applyWorkflowEvent(createWorkflowRun({ postId: 'post-a', definition, now: 1 }), {
    type: 'run/start',
    at: 10,
  })
  const clean = sanitizeWorkflowRun(run, definition, 500)
  assert.equal(clean.status, 'error')
  assert.equal(clean.error, RUN_INTERRUPTED_MESSAGE)
})

test('sanitizeWorkflowRun preserves waiting and success states', () => {
  const definition = createDefinition()
  let run = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  run = applyWorkflowEvent(run, { type: 'node/start', nodeId: 'script', at: 2 })
  run = applyWorkflowEvent(run, { type: 'node/waiting_human', nodeId: 'script', summary: '等待确认', at: 3 })
  const waiting = sanitizeWorkflowRun(run, definition, 500)
  assert.equal(waiting.status, 'waiting_human')
  assert.equal(waiting.error, null)
  assert.equal(waiting.nodeStates.script.status, 'waiting_human')
  assert.equal(waiting.currentNodeId, 'script')

  let done = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  done = applyWorkflowEvent(done, { type: 'node/start', nodeId: 'end', at: 2 })
  done = applyWorkflowEvent(done, { type: 'node/success', nodeId: 'end', at: 3 })
  done = applyWorkflowEvent(done, { type: 'run/done', at: 4 })
  const success = sanitizeWorkflowRun(done, definition, 500)
  assert.equal(success.status, 'success')
  assert.equal(success.error, null)
  assert.equal(success.currentNodeId, null)
})

test('sanitizeWorkflowRun fills missing node states and drops unknown ones', () => {
  const definition = createDefinition()
  const run = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  delete run.nodeStates.script
  run.nodeStates.ghost = {
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    error: null,
    summary: '',
    output: null,
  }

  const clean = sanitizeWorkflowRun(run, definition, 500)
  assert.equal(clean.nodeStates.script.status, 'idle')
  assert.equal(clean.nodeStates.ghost, undefined)
  assert.deepEqual(Object.keys(clean.nodeStates), ['start', 'script', 'end'])
})

test('sanitizeWorkflowRun keeps unknown states when no definition is given', () => {
  const definition = createDefinition()
  const run = createWorkflowRun({ postId: 'post-a', definition, now: 1 })
  run.nodeStates.ghost = {
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    error: null,
    summary: '',
    output: null,
  }
  const clean = sanitizeWorkflowRun(run, undefined, 500)
  assert.equal(clean.nodeStates.ghost.status, 'idle')
})

test('default registry drives a tool node with an injected tool table', async () => {
  const definition = {
    ...createDefinition(),
    nodes: [node('start', 'start'), node('layout', 'tool', { tool: 'renderContentPage' }), node('end', 'end')],
    edges: [edge('start', 'layout'), edge('layout', 'end')],
  }
  const post = createPost()
  const registry = createDefaultNodeRegistry({
    renderContentPage: async ({ node: current }) => ({ status: 'success', summary: `已渲染 ${current.id}` }),
  })

  let result = await runNextNode({
    definition,
    run: createWorkflowRun({ postId: post.id, definition, now: 1 }),
    post,
    registry,
    now: () => 2,
  })
  result = await runNextNode({ definition, run: result.run, post: result.post, registry, now: () => 3 })
  assert.equal(result.nodeId, 'layout')
  assert.equal(result.run.nodeStates.layout.status, 'success')
  assert.equal(result.run.nodeStates.layout.summary, '已渲染 layout')

  result = await runNextNode({ definition, run: result.run, post: result.post, registry, now: () => 4 })
  assert.equal(result.run.status, 'success')
})
