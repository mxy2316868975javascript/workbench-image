/**
 * 节点执行器注册表：只按节点类型取执行器，不读 env、不调模型。
 * 具体执行器由集成层构造，闭包可以持有端点、生成函数或工具表。
 */

import type { NodeExecutor, WorkflowNodeType } from '../types.ts'

export type NodeRegistry = Map<WorkflowNodeType, NodeExecutor>

export function registerExecutor(registry: NodeRegistry, executor: NodeExecutor): NodeRegistry {
  if (!executor || typeof executor !== 'object' || typeof executor.run !== 'function' || !executor.type) {
    throw new TypeError('执行器必须包含 type 和 run(node, context)')
  }
  registry.set(executor.type, executor)
  return registry
}

export function createNodeRegistry(executors: Iterable<NodeExecutor> = []): NodeRegistry {
  const registry: NodeRegistry = new Map()
  for (const executor of executors) registerExecutor(registry, executor)
  return registry
}

/** 未注册时返回 undefined，由调用方给出明确错误，不能伪造成功。 */
export function getExecutor(registry: NodeRegistry, type: WorkflowNodeType): NodeExecutor | undefined {
  return registry.get(type)
}
