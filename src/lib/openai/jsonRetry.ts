/** chatJson 的尝试计划：预算阶梯 + 第二次起关闭 reasoning。纯函数，方便单测。 */

export interface JsonAttemptPlan {
  maxTokens: number
  extra: Record<string, unknown> | undefined
}

export interface JsonAttemptPlanInput {
  base: number
  max: number
  attempts: number
  extra?: Record<string, unknown>
}

export function jsonAttemptPlans({ base, max, attempts, extra }: JsonAttemptPlanInput): JsonAttemptPlan[] {
  const count = Math.max(1, Math.trunc(attempts))
  return Array.from({ length: count }, (_, index) => {
    const attempt = index + 1
    const maxTokens = attempt === 1 ? base : Math.min(max, Math.ceil(base * 2 ** (attempt - 1)))
    if (attempt === 1) return { maxTokens, extra }

    const next = { ...(extra ?? {}) }
    delete next.reasoning_effort
    delete next.thinking
    next.thinking = { type: 'disabled' }
    return { maxTokens, extra: next }
  })
}
