import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Download,
  Loader2,
  Plus,
  Trash2,
  Upload,
  UserRound,
  WandSparkles,
} from 'lucide-react'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { store, useStore } from '../../store/store'
import {
  EMPTY_IP_FORM,
  exportIpLibraryJson,
  importIpLibraryJson,
  type IpFormValues,
} from '../../lib/ip-library'
import { downloadBlobAs } from '../../lib/image-utils'
import { AsyncImage } from '../viewer'
import { Badge, Button, Field, Modal, ProgressBar } from '../ui'

function averageProgress(imageIds: string[] | undefined, images: Record<string, { status: string; progress: number }>): number {
  if (!imageIds?.length) return 0
  const found = imageIds.filter((id) => images[id])
  if (found.length === 0) return 0
  return Math.round(found.reduce((sum, id) => sum + (images[id].status === 'done' ? 100 : images[id].progress), 0) / found.length)
}

function formFromIp(ip: {
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  styleNote?: string
}): IpFormValues {
  return {
    name: ip.name,
    brief: ip.brief,
    appearance: ip.appearance,
    outfit: ip.outfit,
    colors: ip.colors,
    personality: ip.personality,
    styleNote: ip.styleNote ?? '',
  }
}

export function IpLibraryDialog() {
  const {
    project,
    ipLibrary,
    ipLibraryOpen,
    ipError,
    useIpReference,
  } = useReverseStore()
  const main = useStore()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [form, setForm] = useState<IpFormValues>({ ...EMPTY_IP_FORM })
  const [importError, setImportError] = useState<string>()
  const [importedCount, setImportedCount] = useState<number>()
  const fileRef = useRef<HTMLInputElement>(null)
  const wasOpen = useRef(false)

  const activeIp = ipLibrary.find((ip) => ip.id === activeId)
  const selectedId = project?.selectedIpId
  const imageModel = main.settings.model.trim()
  const task = activeIp?.sheetTaskId ? main.tasks[activeIp.sheetTaskId] : undefined
  const taskImage = task?.imageIds?.[0] ? main.images[task.imageIds[0]] : undefined
  const taskRunning = task?.status === 'running'
  const taskDone = task?.status === 'completed' || task?.status === 'partial'
  const taskFailed = task?.status === 'failed' || task?.status === 'cancelled'
  const taskProgress = averageProgress(task?.imageIds, main.images)
  const sheetPreview = activeIp?.sheetTaskId
    ? taskImage?.blob ?? taskImage?.thumbBlob ?? activeIp.sheetBlob
    : activeIp?.sheetBlob
  const activeReady = activeIp?.status === 'ready' && !!activeIp.sheetBlob
  const isSelected = !!activeIp && activeIp.id === selectedId

  // 打开时定位到当前项目选中的 IP；之后 IP 库变化不打断编辑
  useEffect(() => {
    if (ipLibraryOpen && !wasOpen.current) {
      const preferred = project?.selectedIpId && ipLibrary.some((ip) => ip.id === project.selectedIpId)
        ? project.selectedIpId
        : ipLibrary[0]?.id ?? null
      setActiveId(preferred)
      setImportError(undefined)
      setImportedCount(undefined)
    }
    wasOpen.current = ipLibraryOpen
  }, [ipLibraryOpen, ipLibrary, project?.selectedIpId])

  // 切换 IP 或保存后，把存储值同步到表单；用户正在输入时不会被覆盖
  useEffect(() => {
    if (activeIp) {
      setForm(formFromIp(activeIp))
    } else if (!activeId) {
      setForm({ ...EMPTY_IP_FORM, styleNote: project?.sharedPrompt ?? '' })
    }
  }, [activeId, activeIp, project?.sharedPrompt])

  const startNew = () => {
    setActiveId(null)
    setForm({ ...EMPTY_IP_FORM, styleNote: project?.sharedPrompt ?? '' })
    setImportError(undefined)
  }

  const saveForm = (): string | null => {
    if (activeId) {
      reverseStore.updateIp(activeId, form)
      return activeId
    }
    const id = reverseStore.createIpDraft(form)
    if (id) setActiveId(id)
    return id
  }

  const generateSheet = () => {
    const id = saveForm()
    if (!id) return
    reverseStore.generateIpSheet(id)
  }

  const saveSheetAndSelect = async () => {
    if (!activeId) return
    const ok = await reverseStore.saveIpSheet(activeId)
    if (ok) reverseStore.selectIp(activeId)
  }

  const remove = () => {
    if (!activeIp) return
    store.requestConfirm({
      title: '删除原创 IP',
      message: `删除「${activeIp.name}」及其设定表？已经生成的组图历史不会删除。`,
      confirmText: '删除',
      run: () => {
        reverseStore.deleteIp(activeIp.id)
        setActiveId(null)
        setForm({ ...EMPTY_IP_FORM, styleNote: project?.sharedPrompt ?? '' })
      },
    })
  }

  const exportLibrary = async () => {
    if (ipLibrary.length === 0) {
      setImportError('IP 库还是空的，先创建一个角色')
      return
    }
    try {
      const json = await exportIpLibraryJson(ipLibrary)
      downloadBlobAs(new Blob([json], { type: 'application/json;charset=utf-8' }), 'reverse-ip-library.json')
    } catch (err) {
      setImportError(`导出失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const importLibrary = async (file: File | undefined) => {
    if (!file) return
    setImportError(undefined)
    setImportedCount(undefined)
    try {
      const text = await file.text()
      const characters = await importIpLibraryJson(text)
      const count = reverseStore.importIps(characters)
      setImportedCount(count)
    } catch (err) {
      setImportError(`导入失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <Modal
      open={ipLibraryOpen}
      onClose={() => reverseStore.closeIpLibrary()}
      title="原创 IP 库"
      width="max-w-6xl"
    >
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          void importLibrary(event.target.files?.[0])
          event.currentTarget.value = ''
        }}
      />
      <div className="max-h-[78vh] overflow-y-auto p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-ink">AI 生成的角色设定表</div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              IP 只做组图的画面主角，不进入文章正文。设定表会作为 /images/edits 的角色参考图；每个项目可以选择不同 IP。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="xs" onClick={() => void exportLibrary()}>
              <Download className="h-3 w-3" /> 导出 IP 库
            </Button>
            <Button variant="ghost" size="xs" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3 w-3" /> 导入 IP 库
            </Button>
          </div>
        </div>

        {(ipError || importError || importedCount) && (
          <div
            className={`mt-3 rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${
              ipError || importError ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'
            }`}
          >
            {ipError || importError || `已导入 ${importedCount} 个 IP`}
          </div>
        )}

        {!imageModel && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[11px] text-warn">
            <span>还没有配置主生图模型，无法 AI 生成角色设定表。</span>
            <Button variant="ghost" size="xs" onClick={() => store.openSettings()}>去生图设置</Button>
          </div>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="min-w-0">
            <Button variant="default" size="sm" className="w-full" onClick={startNew}>
              <Plus className="h-3.5 w-3.5" /> 新建原创 IP
            </Button>
            <div className="mt-2 max-h-[58vh] space-y-1.5 overflow-y-auto pr-1">
              {ipLibrary.length === 0 ? (
                <div className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[11px] text-ink-3">
                  还没有 IP。新建一个角色，AI 会生成六视图设定表。
                </div>
              ) : (
                ipLibrary.map((ip) => {
                  const selected = ip.id === activeId
                  const current = ip.id === selectedId
                  const itemTask = ip.sheetTaskId ? main.tasks[ip.sheetTaskId] : undefined
                  const itemRunning = itemTask?.status === 'running'
                  const itemDone = itemTask?.status === 'completed' || itemTask?.status === 'partial'
                  return (
                    <button
                      key={ip.id}
                      type="button"
                      onClick={() => {
                        setActiveId(ip.id)
                        setImportError(undefined)
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                        selected ? 'border-accent bg-accent-soft/40' : 'border-line bg-panel hover:border-accent/50'
                      }`}
                    >
                      {ip.sheetBlob ? (
                        <AsyncImage blob={ip.sheetBlob} className="h-10 w-10 shrink-0 rounded object-cover" alt={ip.name} />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-subtle text-ink-3">
                          <UserRound className="h-4 w-4 opacity-60" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-[11px] font-medium text-ink">{ip.name}</span>
                          {current && <Badge tone="success">当前</Badge>}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-ink-3">
                          {ip.status === 'ready'
                            ? '设定表已保存'
                            : itemDone
                              ? '设定表待保存'
                              : itemRunning
                                ? '生成中'
                                : '待生成设定表'}
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </aside>

          <section className="min-w-0 rounded-xl border border-line bg-subtle/20 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-ink">{activeIp ? activeIp.name : '新建原创 IP'}</h3>
                  {activeIp && (
                    <Badge tone={activeReady ? 'success' : taskRunning ? 'accent' : 'warn'}>
                      {activeReady ? '设定表已保存' : taskDone ? '设定表待保存' : taskRunning ? '生成设定表中' : '待生成设定表'}
                    </Badge>
                  )}
                  {isSelected && <Badge tone="success">当前项目主角</Badge>}
                </div>
                <p className="mt-1 text-[11px] text-ink-3">
                  填写角色设定 → AI 生成六视图设定表 → 保存并设为当前 IP。设定表只由 AI 生成，不支持上传。
                </p>
              </div>
              {activeIp && (
                <Button variant="ghost" size="xs" onClick={remove}>
                  <Trash2 className="h-3 w-3" /> 删除
                </Button>
              )}
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_240px]">
              <div className="min-w-0 space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="IP 名称">
                    <input
                      value={form.name}
                      onChange={(event) => setForm({ ...form, name: event.target.value })}
                      placeholder="例如：小满"
                      className="p-2 text-[12px]"
                    />
                  </Field>
                  <Field label="身份 / 物种 / 气质">
                    <input
                      value={form.brief}
                      onChange={(event) => setForm({ ...form, brief: event.target.value })}
                      placeholder="例如：一只总在收拾残局的橘猫"
                      className="p-2 text-[12px]"
                    />
                  </Field>
                </div>
                <Field label="外观" hint="脸、发型、体型、标志性特征">
                  <textarea
                    value={form.appearance}
                    onChange={(event) => setForm({ ...form, appearance: event.target.value })}
                    placeholder="例如：圆脸、短腿、左耳缺一角、总背着一个旧帆布包"
                    className="min-h-16 w-full resize-y p-2 text-[12px] leading-relaxed"
                  />
                </Field>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="服装 / 配饰">
                    <input
                      value={form.outfit}
                      onChange={(event) => setForm({ ...form, outfit: event.target.value })}
                      placeholder="例如：洗旧的卡其围裙"
                      className="p-2 text-[12px]"
                    />
                  </Field>
                  <Field label="配色">
                    <input
                      value={form.colors}
                      onChange={(event) => setForm({ ...form, colors: event.target.value })}
                      placeholder="例如：焦糖橙 + 墨绿 + 米白"
                      className="p-2 text-[12px]"
                    />
                  </Field>
                </div>
                <Field label="性格">
                  <input
                    value={form.personality}
                    onChange={(event) => setForm({ ...form, personality: event.target.value })}
                    placeholder="例如：嘴硬心软、动作慢但可靠"
                    className="p-2 text-[12px]"
                  />
                </Field>
                <Field label="画风参考（可选）" hint="建议使用当前项目的纯风格 Prompt">
                  <textarea
                    value={form.styleNote}
                    onChange={(event) => setForm({ ...form, styleNote: event.target.value })}
                    placeholder="留空则使用干净的中性角色设定表画风"
                    className="min-h-16 w-full resize-y p-2 text-[12px] leading-relaxed"
                  />
                </Field>
              </div>

              <div className="min-w-0">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-line bg-panel">
                  {sheetPreview ? (
                    <AsyncImage blob={sheetPreview} className="max-h-full max-w-full object-contain" alt={`${form.name || 'IP'} 设定表`} />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-ink-3">
                      <UserRound className="h-8 w-8 opacity-40" />
                      <span className="text-[11px]">还没有设定表</span>
                    </div>
                  )}
                </div>
                {taskRunning && (
                  <div className="mt-2">
                    <ProgressBar value={taskProgress} />
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-ink-3">
                      <Loader2 className="h-3 w-3 animate-spin" /> 正在生成六视图设定表…
                    </div>
                  </div>
                )}
                {taskDone && activeIp?.sheetTaskId && (
                  <div className="mt-2 rounded-lg bg-success-soft px-2.5 py-2 text-[10px] leading-relaxed text-success">
                    设定表已生成。保存后才会写入 IP 库，并用于组图参考图。
                  </div>
                )}
                {taskFailed && (
                  <div className="mt-2 flex items-start gap-1 rounded-lg bg-danger-soft px-2.5 py-2 text-[10px] leading-relaxed text-danger">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>设定表生成失败：{task?.status === 'cancelled' ? '已取消' : '请重试'}</span>
                  </div>
                )}
                {activeIp?.error && <div className="mt-2 text-[10px] text-danger">{activeIp.error}</div>}

                <div className="mt-2 flex flex-col gap-1.5">
                  {taskDone && activeIp?.sheetTaskId && (
                    <Button variant="primary" size="sm" onClick={() => void saveSheetAndSelect()}>
                      <Check className="h-3.5 w-3.5" /> 保存并设为当前 IP
                    </Button>
                  )}
                  {activeReady && !isSelected && (
                    <Button variant="primary" size="sm" onClick={() => activeIp && reverseStore.selectIp(activeIp.id)}>
                      <Check className="h-3.5 w-3.5" /> 设为当前 IP
                    </Button>
                  )}
                  <Button
                    variant={activeReady ? 'default' : 'primary'}
                    size="sm"
                    disabled={!form.name.trim() || !imageModel || taskRunning}
                    title={!form.name.trim() ? '先填写 IP 名称' : !imageModel ? '先配置生图模型' : taskRunning ? '正在生成' : undefined}
                    onClick={generateSheet}
                  >
                    {taskRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />}
                    {activeIp?.sheetBlob ? '重新生成设定表' : '生成角色设定表'}
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => saveForm()}>
                    只保存设定，不生成
                  </Button>
                </div>
                <div className="mt-2 text-[10px] leading-relaxed text-ink-3">
                  组图参考图：{useIpReference ? '开启' : '关闭'}。关闭后只用文字描述锁定角色，可在第 4 步切换。
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </Modal>
  )
}
