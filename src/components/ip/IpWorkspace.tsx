/** IP 工坊：内置模板库 + 自定义 IP 的快速/完整流程。 */
import { AlertTriangle, Check, Palette, ShieldCheck, Sparkles, UserRound, WandSparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import type { IpProject } from '../../lib/ip-studio/types'
import { getIpTemplate, listIpTemplates, type IpTemplateId } from '../../lib/ip-template'
import { Badge } from '../ui'
import { IpProjectRail } from './IpProjectRail'
import { IpStyleStage } from './IpStyleStage'
import { IpBriefStage } from './IpBriefStage'
import { IpPrototypeStage } from './IpPrototypeStage'
import { IpAssetsStage } from './IpAssetsStage'
import { IpDeliveryStage } from './IpDeliveryStage'
import { IpTemplateStage } from './IpTemplateStage'
import { QuickIpCreate } from './QuickIpCreate'
import { EmptyHint } from './IpShared'

type StageId = 1 | 2 | 3 | 4 | 5
type WorkspaceMode = 'templates' | 'quick' | 'full'

const STEPS: Array<{ id: StageId; label: string; icon: typeof Palette }> = [
  { id: 1, label: '风格', icon: Palette },
  { id: 2, label: '授权与照片', icon: ShieldCheck },
  { id: 3, label: '原型', icon: UserRound },
  { id: 4, label: '资产', icon: WandSparkles },
  { id: 5, label: '交付', icon: Check },
]

function defaultStage(project: IpProject | undefined): StageId {
  if (!project) return 1
  const frozen = project.specs.some((spec) => spec.id === project.activeSpecId && spec.kind === 'frozen')
  const release = project.releases.find((item) => item.id === project.currentReleaseId)
  if (project.brief.status !== 'ready') return 2
  if (!frozen) return 3
  if (!release || release.assetIds.length === 0) return 4
  return 5
}

function stageHint(project: IpProject, stage: StageId): string {
  if (stage === 2 && project.brief.status !== 'ready') return '待完成授权/照片/简报'
  if (stage === 3) {
    const frozen = project.specs.some((spec) => spec.id === project.activeSpecId && spec.kind === 'frozen')
    return frozen ? '已冻结' : '待冻结 vN'
  }
  if (stage === 4) {
    const release = project.releases.find((item) => item.id === project.currentReleaseId)
    return release ? `${release.assetIds.length} 个资产` : '待扩展'
  }
  return ''
}

interface IpWorkspaceProps {
  /** 快速创建完成后直接打开「做图文」向导 */
  onOpenXhsPost?: () => void
}

export function IpWorkspace({ onOpenXhsPost }: IpWorkspaceProps) {
  const loaded = useIpStudioSelector((state) => state.loaded)
  const projects = useIpStudioSelector((state) => state.projects)
  const activeId = useIpStudioSelector((state) => state.activeProjectId)
  const error = useIpStudioSelector((state) => state.error)
  const notice = useIpStudioSelector((state) => state.notice)
  const quickRunning = useIpStudioSelector((state) => state.quick.running)
  const project = projects.find((item) => item.id === activeId)
  const templateIds = listIpTemplates().map((item) => item.id)
  const [stage, setStage] = useState<StageId>(() => defaultStage(project))
  // 默认进模板库；左栏点已有 IP 或新建后切到完整流程
  const [mode, setMode] = useState<WorkspaceMode>('templates')
  const [templateId, setTemplateId] = useState<IpTemplateId | undefined>(templateIds[0])
  const template = templateId ? getIpTemplate(templateId) : undefined

  useEffect(() => {
    void ipStudioStore.init()
  }, [])

  useEffect(() => {
    setStage(defaultStage(project))
    // 只在切换项目时重置阶段；资产/QA 更新不打断当前步骤
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id])

  if (!loaded) {
    return <div className="flex h-full items-center justify-center text-sm text-ink-3">正在打开 IP 库…</div>
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col lg:flex-row">
      <div className="hidden w-[260px] shrink-0 lg:block">
        <IpProjectRail
          onProjectCreated={() => setMode('full')}
          onProjectSelected={() => setMode('full')}
          selectedTemplateId={mode === 'templates' ? templateId : undefined}
          onSelectTemplate={(id) => {
            setTemplateId(id)
            setMode('templates')
          }}
        />
      </div>
      <div className="max-h-48 shrink-0 overflow-y-auto border-b border-line lg:hidden">
        <IpProjectRail
          onProjectCreated={() => setMode('full')}
          onProjectSelected={() => setMode('full')}
          selectedTemplateId={mode === 'templates' ? templateId : undefined}
          onSelectTemplate={(id) => {
            setTemplateId(id)
            setMode('templates')
          }}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-line bg-panel px-4 py-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="truncate text-sm font-semibold text-ink">
                  {mode === 'templates' ? 'IP 库' : project?.name ?? 'IP 库'}
                </h1>
                {mode === 'templates' && template && (
                  <>
                    <Badge tone="accent">模板 v{template.version}</Badge>
                    <Badge tone="muted">双角色</Badge>
                    <Badge tone="muted">固定服装</Badge>
                  </>
                )}
                {mode !== 'templates' && project?.status === 'legacy' && <Badge tone="muted">旧版 IP</Badge>}
                {mode !== 'templates' && project && <Badge tone="muted">{project.brief.style.id === 'legacy' ? 'legacy' : project.brief.style.id}</Badge>}
                {mode !== 'templates' && project && <Badge tone={project.brief.status === 'ready' ? 'success' : 'warn'}>{project.brief.status === 'ready' ? '简报就绪' : '待简报'}</Badge>}
              </div>
              <p className="mt-0.5 text-[11px] text-ink-3">
                {mode === 'templates'
                  ? '模板锁定角色、服装、配色和画风，只换场景与动作 · 数据仅存本浏览器'
                  : mode === 'quick'
                    ? '填一次表 → 自动生成原型 → 已可用于反推/配图 · 数据仅存本浏览器'
                    : project
                      ? `风格 → 授权与照片 → 原型 → 资产 → 交付 · 数据仅存本浏览器`
                      : '把 1–2 张授权照片变成可确认、可复用、可持续扩展的个人卡通 IP。'}
              </p>
            </div>
            {(error || notice) && (
              <div
                className={`max-w-md rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed ${
                  error ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'
                }`}
              >
                {error ?? notice}
              </div>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-line bg-bg p-0.5">
              {(
                [
                  { value: 'templates' as const, label: '模板库' },
                  { value: 'quick' as const, label: '快速创建' },
                  { value: 'full' as const, label: '完整 IP 包' },
                ]
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  disabled={quickRunning}
                  onClick={() => setMode(item.value)}
                  className={`flex h-6.5 items-center rounded-md px-2.5 text-[10px] font-medium transition-colors ${
                    mode === item.value
                      ? 'bg-accent-soft text-accent'
                      : 'text-ink-3 hover:text-ink'
                  } ${quickRunning ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-ink-3">
              {mode === 'templates'
                ? '内置角色模板，选中后可直接用于配图/组图'
                : mode === 'quick'
                  ? '一个表单 + 一次点击，不生成资产包'
                  : '五步门禁与资产交付'}
            </span>
          </div>

          {mode === 'full' && project && (
            <div className="mt-2 flex gap-1 overflow-x-auto">
              {STEPS.map((step) => {
                const Icon = step.icon
                const active = stage === step.id
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setStage(step.id)}
                    className={`flex min-w-0 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      active ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink'
                    }`}
                    title={stageHint(project, step.id)}
                  >
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${active ? 'bg-accent text-white' : 'bg-subtle text-ink-3'}`}>
                      {step.id}
                    </span>
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{step.label}</span>
                    {stageHint(project, step.id) && <span className="hidden text-[10px] font-normal text-ink-3 md:inline">· {stageHint(project, step.id)}</span>}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-bg p-3">
          {mode === 'templates' ? (
            template ? (
              <IpTemplateStage templateId={template.id} />
            ) : (
              <div className="mx-auto max-w-2xl rounded-xl border border-dashed border-line bg-panel px-4 py-10 text-center text-[12px] text-ink-3">
                还没有内置模板。
              </div>
            )
          ) : mode === 'quick' ? (
            <div className="mx-auto max-w-6xl">
              <QuickIpCreate
                onOpenXhsPost={onOpenXhsPost}
                onOpenFull={() => {
                  setMode('full')
                  setStage(4)
                }}
              />
            </div>
          ) : !project ? (
            <div className="mx-auto max-w-2xl space-y-3">
              <div className="rounded-xl border border-line bg-panel p-6 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h2 className="mt-3 text-base font-semibold text-ink">建立你的个人 IP</h2>
                <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-ink-2">
                  先选一个主风格，再确认肖像授权、上传 1–2 张照片。原型冻结后才扩展头像、贴纸、动作、换装或场景资产。
                </p>
                <div className="mt-4 flex justify-center">
                  <EmptyHint>在左侧点「新建」创建第一个 IP。演示模式不可用。</EmptyHint>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  ['1. 风格', '六种上游风格，按能力路由资产形态。'],
                  ['2. 原型', '先确认像不像本人，再冻结 v1。'],
                  ['3. 交付', 'manifest + 验收记录 + ZIP。'],
                ].map(([title, text]) => (
                  <div key={title} className="rounded-xl border border-line bg-panel p-3">
                    <div className="text-[12px] font-medium text-ink">{title}</div>
                    <div className="mt-1 text-[11px] leading-relaxed text-ink-3">{text}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-6xl">
              {project.status === 'legacy' && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-[11px] leading-relaxed text-warn">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    这是从旧版 IP 库迁移的角色：只有原设定表，没有授权、照片和 approved_anchor。
                    可以继续在反推组图里选择，但不能扩展资产或通过交付校验。请新建完整 IP 后替换。
                  </span>
                </div>
              )}
              {stage === 1 && <IpStyleStage />}
              {stage === 2 && <IpBriefStage />}
              {stage === 3 && <IpPrototypeStage />}
              {stage === 4 && <IpAssetsStage />}
              {stage === 5 && <IpDeliveryStage />}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
