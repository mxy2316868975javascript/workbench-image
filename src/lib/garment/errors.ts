/** 把上游的状态码翻译成可执行的提示，保留原始错误信息 */
import { LlmHttpError } from '../llm'

export function garmentErrorMessage(err: unknown): string {
  const base = err instanceof Error ? err.message : String(err)

  if (/model_not_found|not available for this group/i.test(base)) {
    return `${base}\n这个 key 没有该模型的权限，换一个可用的多模态模型，或到服务商后台开通。`
  }
  if (/upstream access forbidden|service temporarily unavailable/i.test(base)) {
    return `${base}\n上游拒绝了请求：常见原因是额度用尽、模型权限被关闭，或上游临时故障。请到服务商后台确认后重试。`
  }
  if (err instanceof LlmHttpError) {
    if (err.status === 401 || err.status === 403) {
      return `${base}\n密钥无效或没有权限，请在「服装拆解端点」里检查 key。`
    }
    if (err.status === 404) {
      return `${base}\n端点或模型不存在，请确认地址结尾是 /v1、模型名与服务商一致。`
    }
    if (err.status === 429) {
      return `${base}\n请求过于频繁或额度不足，稍后重试或更换 key。`
    }
    if (err.status === 502 || err.status === 503) {
      return `${base}\n上游不可用：可能是额度用尽、模型权限被关闭或服务临时故障。`
    }
  }
  return base
}
