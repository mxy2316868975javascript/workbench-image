/** 设置对话框：端点 / 密钥 / 模型 / 默认参数 / 数据管理，全部仅存本浏览器 IndexedDB */
import { useEffect, useState } from 'react'
import { AlertTriangle, Download, Eye, EyeOff, PlugZap, Trash2, Upload } from 'lucide-react'
import { store, useStoreSelector } from '../store/store'
import { illustrationStore } from '../store/illustrationStore'
import { FALLBACK_SETTINGS } from '../lib/db'
import { fetchModels } from '../lib/connection'
import { parseBackup, type BackupCounts } from '../lib/backup'
import { formatBytes } from '../lib/image-utils'
import { formatEndpoint, startOperation } from '../lib/operation-log'
import {
  BACKGROUND_OPTIONS,
  FORMAT_OPTIONS,
  QUALITY_OPTIONS,
  SIZE_OPTIONS,
  type Settings,
} from '../lib/types'
import { Button, Field, Modal, Select } from './ui'

type TestState = { status: 'idle' | 'testing' | 'ok' | 'error'; message?: string }

export function SettingsDialog() {
  const settingsOpen = useStoreSelector((state) => state.settingsOpen)
  const settings = useStoreSelector((state) => state.settings)
  const taskOrder = useStoreSelector((state) => state.taskOrder)
  const images = useStoreSelector((state) => state.images)
  const storageUsage = useStoreSelector((state) => state.storageUsage)
  const [draft, setDraft] = useState<Settings>(settings)
  const [showKey, setShowKey] = useState(false)
  const [test, setTest] = useState<TestState>({ status: 'idle' })
  const [modelOptions, setModelOptions] = useState<string[]>([])
  const [clearOpen, setClearOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [clearing, setClearing] = useState(false)
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null)
  const [backupError, setBackupError] = useState('')
  const [pendingImport, setPendingImport] = useState<{
    file: File
    counts: BackupCounts
    size: number
    warning?: string
  } | null>(null)

  // 每次打开时同步当前设置
  useEffect(() => {
    if (settingsOpen) {
      setDraft(settings)
      setTest({ status: 'idle' })
      setModelOptions([])
    }
  }, [settingsOpen, settings])

  if (!settingsOpen) return null

  const save = () => void store.updateSettings(draft)

  const testConnection = async () => {
    setTest({ status: 'testing' })
    const trace = startOperation({
      groupId: 'settings:connect',
      groupTitle: '生图端点测试',
      workspace: 'settings',
      kind: 'probe.models',
      title: '测试连接',
      model: draft.model,
      modelSource: 'main-settings',
      endpoint: formatEndpoint(draft.baseUrl, '/models'),
      transport: 'models',
      streaming: false,
    })
    const probe = await fetchModels(draft.baseUrl, draft.apiKey, undefined, trace)
    if (probe.status === 'ok') {
      trace.finish({ preview: probe.models.length ? `${probe.models.length} 个可用模型` : '连接正常' })
      setModelOptions(probe.models)
      setTest({
        status: 'ok',
        message: probe.models.length ? `连接正常，可用模型：${probe.models.join('、')}` : '连接正常',
      })
      return
    }
    if (probe.status === 'unknown') {
      trace.finish({ preview: '连接正常，端点未提供模型列表' })
      setModelOptions([])
      setTest({ status: 'ok', message: '连接正常，端点未提供模型列表，可手动填写模型名' })
      return
    }
    trace.fail(new Error(probe.message ?? '连接失败'))
    setModelOptions([])
    setTest({ status: 'error', message: `连接失败：${probe.message ?? '未知错误'}` })
  }

  const exportBackup = async () => {
    setBackupError('')
    setBackupBusy('export')
    try {
      await store.exportBackup()
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : String(err))
    } finally {
      setBackupBusy(null)
    }
  }

  const chooseBackup = async (file: File | undefined) => {
    if (!file) return
    setBackupError('')
    setBackupBusy('import')
    try {
      const result = parseBackup(await file.text())
      if (!result.ok) {
        setBackupError(result.error)
        return
      }
      setPendingImport({ file, counts: result.counts, size: file.size, warning: result.warning })
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : String(err))
    } finally {
      setBackupBusy(null)
    }
  }

  const confirmImport = async () => {
    if (!pendingImport) return
    setBackupError('')
    setBackupBusy('import')
    try {
      await store.importBackup(pendingImport.file)
      await illustrationStore.reload()
      setPendingImport(null)
      store.closeSettings()
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : String(err))
    } finally {
      setBackupBusy(null)
    }
  }

  return (
    <>
      <Modal open={settingsOpen} onClose={() => store.closeSettings()} title="设置" width="max-w-xl">
      <div className="space-y-4">
        <div className="rounded-lg bg-accent-soft px-3 py-2 text-xs leading-relaxed text-accent">
          所有配置（含密钥）仅保存在本浏览器的 IndexedDB 中，不经过任何后端存储。默认端点通过本地转发访问以绕过 CORS。
        </div>

        <Field label="API 端点 (Base URL)" hint="默认走本地转发 /api/relay/v1">
          <input
            value={draft.baseUrl}
            onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
            placeholder="/api/relay/v1 或 https://api.example.com/v1"
            className="h-9 w-full px-3 text-[13px]"
          />
        </Field>

        <Field label="API Key" hint="仅存本地">
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="sk-…（免鉴权端点可留空）"
              className="h-9 w-full px-3 pr-9 text-[13px]"
            />
            <button
              onClick={() => setShowKey((s) => !s)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink cursor-pointer"
              title={showKey ? '隐藏' : '显示'}
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-ink-3">
            本地转发或无需鉴权的端点可以留空；远程端点通常必须填写，否则生成时会被拒绝。
          </p>
        </Field>

        <Field label="模型" hint={modelOptions.length ? '可点选上次连接返回的模型' : undefined}>
          <input
            value={draft.model}
            onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            placeholder="gpt-image-1"
            list="model-options"
            className="h-9 w-full px-3 text-[13px]"
          />
          <datalist id="model-options">
            {modelOptions.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="默认尺寸">
            <Select
              value={draft.defaultParams.size}
              options={SIZE_OPTIONS}
              onChange={(v) => setDraft({ ...draft, defaultParams: { ...draft.defaultParams, size: v } })}
            />
          </Field>
          <Field label="默认质量">
            <Select
              value={draft.defaultParams.quality}
              options={QUALITY_OPTIONS}
              onChange={(v) => setDraft({ ...draft, defaultParams: { ...draft.defaultParams, quality: v } })}
            />
          </Field>
          <Field label="默认背景">
            <Select
              value={draft.defaultParams.background}
              options={BACKGROUND_OPTIONS}
              onChange={(v) => setDraft({ ...draft, defaultParams: { ...draft.defaultParams, background: v } })}
            />
          </Field>
          <Field label="默认格式">
            <Select
              value={draft.defaultParams.output_format}
              options={FORMAT_OPTIONS}
              onChange={(v) => setDraft({ ...draft, defaultParams: { ...draft.defaultParams, output_format: v } })}
            />
          </Field>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
          <input
            type="checkbox"
            checked={draft.autoRetry}
            onChange={(e) => setDraft({ ...draft, autoRetry: e.target.checked })}
            className="accent-[var(--accent)]"
          />
          失败后自动重试一次（间隔 1.5 秒）
        </label>

        {/* 连接测试 */}
        <div className="flex items-center gap-2">
          <Button variant="default" onClick={testConnection} disabled={test.status === 'testing'}>
            <PlugZap className="h-4 w-4" />
            {test.status === 'testing' ? '测试中…' : '测试连接'}
          </Button>
          {test.status === 'ok' && <span className="text-xs text-success">{test.message}</span>}
          {test.status === 'error' && <span className="text-xs text-danger break-all">{test.message}</span>}
        </div>

        {/* 数据备份 */}
        <div className="border-t border-line pt-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 text-[11px] leading-5 text-ink-3">
              <div className="text-[13px] font-medium text-ink">数据备份</div>
              <div className="mt-0.5">
                导出任务、图片、自定义模板、配图项目和设置；不包含 API Key。
              </div>
              <div>导入会覆盖当前任务与图片，设置合并但保留当前密钥。</div>
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <Button
                variant="default"
                size="sm"
                disabled={backupBusy !== null}
                onClick={() => void exportBackup()}
              >
                <Download className="h-3.5 w-3.5" />
                {backupBusy === 'export' ? '导出中…' : '导出备份'}
              </Button>
              <label
                className={`flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line px-2 text-xs text-ink-2 transition-colors hover:bg-hover ${
                  backupBusy ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                {backupBusy === 'import' ? '读取中…' : '导入备份'}
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.currentTarget.value = ''
                    void chooseBackup(file)
                  }}
                />
              </label>
            </div>
          </div>
          {backupError && (
            <div className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">
              {backupError}
            </div>
          )}
        </div>

        {/* 数据管理 */}
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="min-w-0 text-[11px] leading-5 text-ink-3">
            <div className="text-[13px] font-medium text-ink">数据管理</div>
            <div className="mt-0.5">
              已存 {taskOrder.length} 个任务 / {Object.keys(images).length} 张图片
              {storageUsage ? `（${(storageUsage.usage / 1024 / 1024).toFixed(1)} MB）` : ''}
            </div>
            <div>清空后设置与密钥保留，任务与图片不可恢复</div>
          </div>
          <Button
            variant="danger"
            size="sm"
            className="shrink-0 self-center"
            disabled={taskOrder.length === 0}
            onClick={() => {
              setConfirmText('')
              setClearOpen(true)
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> 清空数据库
          </Button>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDraft({ ...FALLBACK_SETTINGS, apiKey: '', baseUrl: FALLBACK_SETTINGS.baseUrl, model: FALLBACK_SETTINGS.model })}
          >
            重置为默认
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => store.closeSettings()}>取消</Button>
            <Button variant="primary" onClick={save} disabled={!draft.baseUrl.trim() || !draft.model.trim()}>保存</Button>
          </div>
        </div>
      </div>
    </Modal>

    {/* 清空数据库二次确认：需输入「清空」才能执行 */}
    <Modal open={clearOpen} onClose={() => setClearOpen(false)} title="确认清空数据库" width="max-w-md">
      <div className="space-y-3">
        <div className="flex gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-xs leading-relaxed text-danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            将永久删除全部任务与图片（当前 {taskOrder.length} 个任务 / {Object.keys(images).length} 张图片），
            此操作不可恢复。设置与 API 密钥会保留。
          </span>
        </div>
        <Field label="安全确认" hint={`输入「清空」以启用按钮`}>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="清空"
            className="h-9 w-full px-3 text-[13px]"
            autoFocus
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setClearOpen(false)}>取消</Button>
          <Button
            variant="danger"
            disabled={confirmText !== '清空' || clearing}
            onClick={async () => {
              setClearing(true)
              try {
                await store.clearDatabase()
                setClearOpen(false)
                store.closeSettings()
              } finally {
                setClearing(false)
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> {clearing ? '清空中…' : '确认清空'}
          </Button>
        </div>
      </div>
      </Modal>

      {/* 导入备份二次确认 */}
      <Modal
        open={!!pendingImport}
        onClose={() => setPendingImport(null)}
        title="确认导入备份"
        width="max-w-md"
      >
        {pendingImport && (
          <div className="space-y-3">
            <div className="flex gap-2 rounded-lg bg-warn-soft px-3 py-2.5 text-xs leading-relaxed text-warn">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                将覆盖当前全部任务、图片、自定义模板和配图项目；设置会合并，但 API Key 保留当前浏览器里的值。
                此操作不可撤销。
              </span>
            </div>
            <div className="rounded-lg border border-line px-3 py-2 text-xs leading-relaxed text-ink-2">
              备份包含：{pendingImport.counts.tasks} 个任务 / {pendingImport.counts.images} 张图片 /{' '}
              {pendingImport.counts.customTemplates} 个自定义模板 / {pendingImport.counts.illustrationProjects} 个配图项目
              <div className="mt-1 text-ink-3">文件大小：{formatBytes(pendingImport.size)}</div>
              {pendingImport.warning && (
                <div className="mt-1 text-warn">{pendingImport.warning}</div>
              )}
            </div>
            {backupError && (
              <div className="rounded-lg bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">
                {backupError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPendingImport(null)}>取消</Button>
              <Button
                variant="primary"
                disabled={backupBusy === 'import'}
                onClick={() => void confirmImport()}
              >
                <Upload className="h-3.5 w-3.5" />
                {backupBusy === 'import' ? '导入中…' : '确认导入'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
