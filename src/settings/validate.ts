import type { ModelSettings } from './types'

export type SettingsField = 'baseUrl' | 'model' | 'concurrency' | `defaults.${keyof ModelSettings['defaults']}`

export type SettingsErrors = Partial<Record<SettingsField, string>>

function isValidBaseUrl(value: string): boolean {
  if (value.startsWith('/')) return !value.startsWith('//')
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** 纯校验：返回字段级错误，不读 store、不发请求。 */
export function validateModelSettings(settings: ModelSettings): SettingsErrors {
  const errors: SettingsErrors = {}

  const baseUrl = settings.baseUrl.trim()
  if (!baseUrl) {
    errors.baseUrl = '请填写模型端点地址'
  } else if (!isValidBaseUrl(baseUrl)) {
    errors.baseUrl = '地址需以 http(s):// 或 / 开头'
  }

  if (!settings.model.trim()) {
    errors.model = '请填写模型名称'
  }

  if (!Number.isInteger(settings.concurrency) || settings.concurrency < 1 || settings.concurrency > 6) {
    errors.concurrency = '并发数需为 1-6 的整数'
  }

  if (!/^\d+x\d+$/.test(settings.defaults.size.trim())) {
    errors['defaults.size'] = '尺寸格式应为 宽x高，例如 1024x1024'
  }

  return errors
}

export function hasErrors(errors: SettingsErrors): boolean {
  return Object.keys(errors).length > 0
}
