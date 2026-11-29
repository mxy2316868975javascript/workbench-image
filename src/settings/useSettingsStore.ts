import { create } from 'zustand'
import { deleteModelSettings, loadModelSettings, saveModelSettings } from '@/lib/db/settings'
import { messageOf } from '@/lib/errors'
import { listModels } from '@/lib/models'
import { useAppStore } from '@/store/appStore'
import { DEFAULT_MODEL_SETTINGS, isConfigured, type ModelSettings } from './types'
import { hasErrors, type SettingsErrors, validateModelSettings } from './validate'

export type ConnectionState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success'; models: string[] }
  | { status: 'error'; message: string }

interface SettingsState {
  settings: ModelSettings
  errors: SettingsErrors
  loaded: boolean
  saving: boolean
  connection: ConnectionState
  initialize: () => Promise<void>
  update: (patch: Partial<ModelSettings>) => void
  updateDefaults: (patch: Partial<ModelSettings['defaults']>) => void
  save: () => Promise<boolean>
  testConnection: () => Promise<void>
  reset: () => Promise<void>
}

function freshSettings(): ModelSettings {
  return { ...DEFAULT_MODEL_SETTINGS, defaults: { ...DEFAULT_MODEL_SETTINGS.defaults } }
}

let initPromise: Promise<void> | null = null

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: freshSettings(),
  errors: {},
  loaded: false,
  saving: false,
  connection: { status: 'idle' },

  initialize: () => {
    initPromise ??= (async () => {
      const settings = await loadModelSettings()
      set({ settings, loaded: true })
      if (!isConfigured(settings)) {
        useAppStore.getState().openDialog('settings')
      }
    })()
    return initPromise
  },

  update: (patch) =>
    set((state) => ({
      settings: { ...state.settings, ...patch },
      errors: {},
      connection: { status: 'idle' },
    })),

  updateDefaults: (patch) =>
    set((state) => ({
      settings: { ...state.settings, defaults: { ...state.settings.defaults, ...patch } },
      errors: {},
      connection: { status: 'idle' },
    })),

  save: async () => {
    const { settings } = get()
    const errors = validateModelSettings(settings)
    if (hasErrors(errors)) {
      set({ errors })
      return false
    }

    set({ saving: true })
    try {
      await saveModelSettings(settings)
      useAppStore.getState().pushToast('success', '模型配置已保存')
      return true
    } catch (error) {
      useAppStore.getState().pushToast('error', `保存失败：${messageOf(error)}`)
      return false
    } finally {
      set({ saving: false })
    }
  },

  testConnection: async () => {
    const { settings } = get()
    const errors = validateModelSettings(settings)
    if (hasErrors(errors)) {
      set({ errors })
      return
    }

    set({ connection: { status: 'testing' } })
    try {
      const models = await listModels({ baseUrl: settings.baseUrl, apiKey: settings.apiKey })
      set({ connection: { status: 'success', models } })
    } catch (error) {
      set({ connection: { status: 'error', message: messageOf(error) } })
    }
  },

  reset: async () => {
    try {
      await deleteModelSettings()
    } catch (error) {
      useAppStore.getState().pushToast('error', `清除失败：${messageOf(error)}`)
      return
    }

    set({ settings: freshSettings(), errors: {}, connection: { status: 'idle' } })
    useAppStore.getState().pushToast('success', '已清除模型配置')
  },
}))
