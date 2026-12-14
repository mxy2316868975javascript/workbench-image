/** 工作流节点的业务阶段：只表达「这一步做什么」，与运行状态正交。 */
export type WorkflowStage = 'capture' | 'analyze' | 'review' | 'generate' | 'deliver'

export const WORKFLOW_STAGE_LABEL: Record<WorkflowStage, string> = {
  capture: '采集',
  analyze: '分析',
  review: '人工',
  generate: '生成',
  deliver: '交付',
}
