import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createDefaultNodeRegistry,
  createToolExecutor,
  DEFAULT_WORKFLOW_EXECUTORS,
  endExecutor,
  humanExecutor,
  startExecutor,
  toolExecutor,
} from './executors/defaults.ts'
import { getExecutor } from './registry.ts'

const context = { post: {}, run: {}, definition: {}, emit() {} }

test('start and end executors report real completion', async () => {
  assert.deepEqual(await startExecutor.run({}, context), { status: 'success', summary: '流程已开始' })
  assert.deepEqual(await endExecutor.run({}, context), { status: 'success', summary: '工作流已完成' })
})

test('human executor pauses for confirmation', async () => {
  const result = await humanExecutor.run({ title: 'QA', config: { gate: 'self-review' } }, context)
  assert.equal(result.status, 'waiting_human')
  assert.match(result.summary, /self-review/)
})

test('tool executor runs handlers injected by the caller', async () => {
  const calls = []
  const executor = createToolExecutor({
    renderContentPage: async ({ node, context: received }) => {
      calls.push({ node, received })
      return { status: 'success', summary: `已渲染 ${node.id}` }
    },
  })
  const node = { id: 'layout', type: 'tool', title: '排版', config: { tool: 'renderContentPage' } }
  const result = await executor.run(node, context)
  assert.equal(result.status, 'success')
  assert.equal(result.summary, '已渲染 layout')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].received, context)
})

test('tool executor reports missing config and unregistered tools', async () => {
  const noConfig = await toolExecutor.run({ id: 'tool-a', title: '未知工具', config: {} }, context)
  assert.equal(noConfig.status, 'error')
  assert.match(noConfig.error, /缺少 config.tool/)

  const unregistered = await toolExecutor.run(
    { id: 'tool-b', title: '排版', config: { tool: 'renderContentPage' } },
    context,
  )
  assert.equal(unregistered.status, 'error')
  assert.match(unregistered.error, /工具未注册：renderContentPage/)
})

test('tool executor converts thrown handler errors into error results', async () => {
  const executor = createToolExecutor({
    boom: async () => {
      throw new Error('磁盘写入失败')
    },
  })
  const result = await executor.run({ id: 'tool-c', title: '导出', config: { tool: 'boom' } }, context)
  assert.deepEqual(result, { status: 'error', error: '磁盘写入失败' })
})

test('default registry contains deterministic nodes but not llm/image', () => {
  const registry = createDefaultNodeRegistry()
  assert.equal(getExecutor(registry, 'start'), startExecutor)
  assert.equal(getExecutor(registry, 'end'), endExecutor)
  assert.equal(getExecutor(registry, 'human'), humanExecutor)
  assert.equal(getExecutor(registry, 'tool')?.type, 'tool')
  assert.equal(getExecutor(registry, 'llm'), undefined)
  assert.equal(getExecutor(registry, 'image'), undefined)

  assert.deepEqual(
    DEFAULT_WORKFLOW_EXECUTORS.map((executor) => executor.type),
    ['start', 'end', 'human', 'tool'],
  )
})

test('default registry accepts an injected tool table', async () => {
  const registry = createDefaultNodeRegistry({
    buildExportPackage: async () => ({ status: 'success', summary: '导出包已生成' }),
  })
  const executor = getExecutor(registry, 'tool')
  const result = await executor.run(
    { id: 'export', type: 'tool', title: '导出', config: { tool: 'buildExportPackage' } },
    context,
  )
  assert.deepEqual(result, { status: 'success', summary: '导出包已生成' })
})
