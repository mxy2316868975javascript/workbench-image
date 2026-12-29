import { useStore } from 'zustand'
import { clearEndpointSettings, loadEndpointSettings, saveEndpointSettings } from '../lib/db/endpointRepo'
import {
  type AppEndpoints,
  ENV_ENDPOINTS,
  endpointStore,
  hasEndpointErrors,
  normalizeEndpoints,
  parseStoredEndpoints,
  setEndpoints,
  validateEndpoints,
} from '../lib/endpoints'

/** 订阅当前生效端点，设置保存后相关 UI 即时刷新。 */
export function useEndpoints(): AppEndpoints {
  return useStore(endpointStore, (state) => state.endpoints)
}

/** 应用启动时加载本地覆盖；失败或数据损坏时保留 `.env` 默认值。 */
export async function hydrateEndpoints(): Promise<void> {
  try {
    const stored = await loadEndpointSettings()
    const parsed = parseStoredEndpoints(stored)
    if (parsed) setEndpoints(parsed)
  } catch (error) {
    console.warn('[端点] 读取本地配置失败，使用 .env 默认值', error)
  } finally {
    endpointStore.setState({ hydrated: true })
  }
}

export async function saveEndpoints(input: AppEndpoints): Promise<AppEndpoints> {
  const errors = validateEndpoints(input)
  if (hasEndpointErrors(errors)) {
    throw new Error('端点配置校验失败')
  }
  const next = normalizeEndpoints(input)
  await saveEndpointSettings(next)
  setEndpoints(next)
  return next
}

export async function resetEndpoints(): Promise<AppEndpoints> {
  await clearEndpointSettings()
  const defaults = normalizeEndpoints(ENV_ENDPOINTS)
  setEndpoints(defaults)
  return defaults
}
