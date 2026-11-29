/**
 * 快速创建 IP 的进度模型。
 * 任务等待已抽到 ../task-wait，这里只保留步骤、状态和输入类型。
 */
import type { IpStyleId } from './types'

export {
  waitForTaskCompletion,
  type TaskWaitOptions as QuickIpWaitOptions,
  type TaskWaitResult as QuickIpWaitResult,
} from '../task-wait'

export const QUICK_IP_STEPS = ['create', 'brief', 'photo', 'generate', 'adopt', 'freeze'] as const

export type QuickIpStep = (typeof QUICK_IP_STEPS)[number]

export const QUICK_IP_STEP_LABELS: Record<QuickIpStep, string> = {
  create: '创建 IP 项目',
  brief: '写入授权与简报',
  photo: '处理身份照片',
  generate: '生成原型候选',
  adopt: '采用候选图',
  freeze: '冻结 v1',
}

export interface QuickIpState {
  running: boolean
  step: QuickIpStep | null
  error?: string
  /** 快速流程创建的项目；重试时复用它 */
  projectId?: string
  /** 项目、授权、照片和 ready 简报都已就绪 */
  setupComplete: boolean
  done: boolean
}

export const INITIAL_QUICK_IP_STATE: QuickIpState = {
  running: false,
  step: null,
  setupComplete: false,
  done: false,
}

export interface QuickIpInput {
  name: string
  /** 缺省 IP-04，与新建项目默认值一致 */
  styleId?: IpStyleId
  photo: File
  consent: boolean
}
