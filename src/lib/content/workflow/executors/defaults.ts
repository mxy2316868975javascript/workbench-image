/**
 * 默认执行器：start / end / human / tool。
 * llm 和 image 故意不注册，避免在没有模型端点时伪造成功。
 */

import type { NodeExecutor, NodeResult, WorkflowContext, WorkflowNode } from '../../types.ts'
import { createNodeRegistry, type NodeRegistry } from '../registry.ts'

export interface ToolHandlerInput {
  node: WorkflowNode
  context: WorkflowContext
}

export type ToolHandler = (input: ToolHandlerInput) => NodeResult | Promise<NodeResult>

export type ToolHandlerMap = Record<string, ToolHandler>

function errorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message) return cause.message
  return '工具执行失败'
}

export const startExecutor: NodeExecutor = {
  type: 'start',
  async run() {
    return { status: 'success', summary: '流程已开始' }
  },
}

export const endExecutor: NodeExecutor = {
  type: 'end',
  async run() {
    return { status: 'success', summary: '工作流已完成' }
  },
}

export const humanExecutor: NodeExecutor = {
  type: 'human',
  async run(node) {
    const gate = typeof node.config.gate === 'string' && node.config.gate ? node.config.gate : node.title
    return { status: 'waiting_human', summary: `等待人工确认：${gate}` }
  },
}

/**
 * 工具执行器按 node.config.tool 查表。
 * 表由调用方注入；没有对应工具时返回明确错误，不假装执行成功。
 */
export function createToolExecutor(tools: ToolHandlerMap): NodeExecutor {
  return {
    type: 'tool',
    async run(node, context) {
      const toolName = typeof node.config.tool === 'string' ? node.config.tool.trim() : ''
      if (!toolName) {
        return { status: 'error', error: `工具节点「${node.title}」缺少 config.tool` }
      }
      const handler = tools[toolName]
      if (typeof handler !== 'function') {
        return { status: 'error', error: `工具未注册：${toolName}` }
      }
      try {
        return await handler({ node, context })
      } catch (cause) {
        return { status: 'error', error: errorMessage(cause) }
      }
    },
  }
}

export const toolExecutor: NodeExecutor = createToolExecutor({})

export const DEFAULT_WORKFLOW_EXECUTORS: readonly NodeExecutor[] = [
  startExecutor,
  endExecutor,
  humanExecutor,
  toolExecutor,
]

/** 默认注册表只含确定性节点和人工暂停；llm/image 由集成层追加。 */
export function createDefaultNodeRegistry(tools: ToolHandlerMap = {}): NodeRegistry {
  return createNodeRegistry([startExecutor, endExecutor, humanExecutor, createToolExecutor(tools)])
}
