/** IP 工坊左侧项目栏：内置模板 + 我的 IP。 */
import { Archive, Palette, Plus, Trash2, Upload, UserRound } from 'lucide-react'
import { useRef, useState } from 'react'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import { store } from '../../store/store'
import { getIpStyle, IP_STYLES } from '../../lib/ip-studio/styles'
import type { IpStyleId } from '../../lib/ip-studio/types'
import { listIpTemplates, type IpTemplateId } from '../../lib/ip-template'
import { Badge, Button, Select } from '../ui'

interface IpProjectRailProps {
  /** 通过左栏新建项目后，通知工作区切到完整流程 */
  onProjectCreated?: () => void
  /** 点选已有项目后，通知工作区切到项目视图 */
  onProjectSelected?: () => void
  /** 当前选中的内置模板 */
  selectedTemplateId?: IpTemplateId
  onSelectTemplate?: (id: IpTemplateId) => void
}

export function IpProjectRail({
  onProjectCreated,
  onProjectSelected,
  selectedTemplateId,
  onSelectTemplate,
}: IpProjectRailProps = {}) {
  const projects = useIpStudioSelector((state) => state.projects)
  const activeId = useIpStudioSelector((state) => state.activeProjectId)
  const error = useIpStudioSelector((state) => state.error)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [styleId, setStyleId] = useState<IpStyleId>('IP-04')
  const fileRef = useRef<HTMLInputElement>(null)
  const templates = listIpTemplates()

  const create = async () => {
    const id = await ipStudioStore.createProject(name, styleId)
    if (id) {
      setName('')
      setCreating(false)
      onProjectCreated?.()
    }
  }

  return (
    <aside className="flex h-full min-h-0 w-full flex-col border-r border-line bg-panel">
      <div className="shrink-0 space-y-2 border-b border-line p-3">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold text-ink">IP 库</div>
          <Button size="xs" variant="primary" onClick={() => setCreating((value) => !value)}>
            <Plus className="h-3 w-3" /> 新建
          </Button>
        </div>
        {creating && (
          <div className="space-y-1.5 rounded-lg border border-line bg-subtle/30 p-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：小满"
              className="w-full p-2 text-[12px]"
              autoFocus
            />
            <Select
              value={styleId}
              options={IP_STYLES.map((style) => ({ value: style.id, label: `${style.id} ${style.displayName}` }))}
              onChange={(value) => setStyleId(value as IpStyleId)}
              size="sm"
            />
            <div className="flex gap-1.5">
              <Button size="sm" variant="primary" className="flex-1" disabled={!name.trim()} onClick={() => void create()}>
                创建
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCreating(false)}>
                取消
              </Button>
            </div>
          </div>
        )}
        {error && <div className="rounded bg-danger-soft px-2 py-1.5 text-[10px] leading-relaxed text-danger">{error}</div>}
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
        <div className="px-1 pt-1 text-[10px] font-medium text-ink-3">内置模板</div>
        {templates.map((template) => {
          const active = template.id === selectedTemplateId
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => onSelectTemplate?.(template.id)}
              className={`flex w-full items-start gap-2 rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                active ? 'border-accent bg-accent-soft/40' : 'border-line bg-panel hover:border-accent/50'
              }`}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-accent-soft text-accent">
                <Palette className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="truncate text-[11px] font-medium text-ink">{template.name}</span>
                  <Badge tone="accent">模板</Badge>
                </div>
                <div className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-ink-3">{template.summary}</div>
                <div className="mt-1 flex items-center gap-1">
                  {template.style.colorRules.map((rule) => (
                    <span
                      key={rule.hex}
                      className="h-2.5 w-2.5 rounded-full border border-line"
                      style={{ backgroundColor: rule.hex }}
                      title={`${rule.name} ${rule.hex}`}
                    />
                  ))}
                  <span className="ml-1 text-[10px] text-ink-3">固定角色 · 只换场景</span>
                </div>
              </div>
            </button>
          )
        })}

        <div className="px-1 pt-2 text-[10px] font-medium text-ink-3">我的 IP</div>
        {projects.length === 0 && (
          <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[11px] leading-relaxed text-ink-3">
            还没有自定义 IP。点「新建」先选风格，再确认照片授权和人物原型。
          </div>
        )}
        {projects.map((project) => {
          const active = !selectedTemplateId && project.id === activeId
          const frozen = project.specs.find((spec) => spec.id === project.activeSpecId)
          const release = project.releases.find((item) => item.id === project.currentReleaseId)
          const styleName =
            project.brief.style.id === 'legacy'
              ? '旧版'
              : getIpStyle(project.brief.style.id).displayName
          return (
            <div
              key={project.id}
              className={`group rounded-lg border p-2 transition-colors ${
                active ? 'border-accent bg-accent-soft/40' : 'border-line bg-panel hover:border-accent/50'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  void ipStudioStore.setActiveProject(project.id)
                  onProjectSelected?.()
                }}
                className="flex w-full items-start gap-2 text-left"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-subtle text-ink-3">
                  <UserRound className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-[11px] font-medium text-ink">{project.name}</span>
                    {project.status === 'legacy' && <Badge tone="muted">旧版</Badge>}
                    {project.status === 'archived' && <Badge tone="muted">已归档</Badge>}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-ink-3">{styleName}</div>
                  <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-ink-3">
                    <span>{frozen ? frozen.versionLabel : 'd1'}</span>
                    {release && <span>· {release.release}</span>}
                    {project.brief.status === 'ready' ? <span>· 简报就绪</span> : <span>· 待简报</span>}
                  </div>
                </div>
              </button>
              <div className="mt-1.5 flex justify-end gap-1 transition-opacity lg:opacity-0 lg:group-hover:opacity-100">
                <Button
                  size="xs"
                  variant="ghost"
                  title="归档/恢复"
                  onClick={() => void ipStudioStore.archiveProject(project.id)}
                >
                  <Archive className="h-3 w-3" />
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  title="删除 IP"
                  onClick={() =>
                    store.requestConfirm({
                      title: '删除个人 IP',
                      message: `删除「${project.name}」及其照片、资产和交付记录？此操作不可撤销。`,
                      confirmText: '删除',
                      run: () => void ipStudioStore.deleteProject(project.id),
                    })
                  }
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="shrink-0 border-t border-line p-2 text-[10px] leading-relaxed text-ink-3">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) {
              void file.text().then((text) => ipStudioStore.importLegacyLibrary(text))
            }
            event.target.value = ''
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <span>照片与资产只存本机；生成时才发送到你配置的端点。</span>
          <Button size="xs" variant="ghost" onClick={() => fileRef.current?.click()} title="导入旧版 IP 库 JSON">
            <Upload className="h-3 w-3" /> 导入旧版
          </Button>
        </div>
      </div>
    </aside>
  )
}
