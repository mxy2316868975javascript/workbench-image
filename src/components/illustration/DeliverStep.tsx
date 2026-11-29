/** 第 5 步：保存交付。默认只导出 PNG，目录结构与上游一致。 */
import { useState } from 'react'
import { ArrowLeft, Check, Copy, Download, Loader2, Package } from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { useStore } from '../../store/store'
import { Badge, Button } from '../ui'
import { buildShotFilename } from '../../lib/illustration/prompt'
import { downloadBlobAs } from '../../lib/image-utils'
import {
  buildDeliveryReport,
  deliveryCounts,
  packageFolderName,
} from '../../lib/illustration/package'
import { shotTaskStatus } from '../../lib/illustration/project'

export function DeliverStep() {
  const { activeProjectId, projects, exporting, exportError } = useIllustrationStore()
  const { tasks } = useStore()
  const [includeReports, setIncludeReports] = useState(false)
  const [copied, setCopied] = useState(false)
  const project = activeProjectId ? projects[activeProjectId] : undefined
  if (!project) return null

  const doneShots = project.shots.filter(
    (shot) => shotTaskStatus(shot, shot.taskId ? tasks[shot.taskId] : undefined) === 'done',
  )
  const counts = deliveryCounts(project, doneShots)
  const report = buildDeliveryReport(project, doneShots)
  const folder = packageFolderName(project)

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  }

  const downloadRendered = async (shotId: string, index: number, theme: string) => {
    try {
      const blob = await illustrationStore.renderShot(shotId)
      downloadBlobAs(blob, buildShotFilename(index, theme || '未命名'))
    } catch {
      /* 渲染失败时保持列表不变 */
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 p-4">
      <div className="rounded-xl border border-line bg-panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-ink">第 5 步 · 保存交付</div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              新项目导出母版成品：AI 图只做无字插画层，标题、核心观点和标注由排版层绘制。
              旧项目仍按原图导出。目录为 <code className="rounded bg-subtle px-1">{folder}/</code>，
              文件名按 <code className="rounded bg-subtle px-1">01-topic-name.png</code> 排序。
            </p>
          </div>
          <Badge tone={counts.done === counts.total ? 'success' : 'warn'}>
            已生成 {counts.done}/{counts.total}
          </Badge>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
          <Stat label="通过" value={counts.pass} tone="success" />
          <Stat label="警告" value={counts.warn} tone="warn" />
          <Stat label="失败" value={counts.fail} tone="danger" />
          <Stat label="未质检" value={counts.unchecked} tone="muted" />
        </div>

        {exportError && (
          <div className="mt-3 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
            {exportError}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            disabled={counts.done === 0 || exporting}
            onClick={() => void illustrationStore.exportPackage(includeReports)}
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {exporting ? '正在打包…' : `导出配图包（${counts.done} 张）`}
          </Button>
          <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
            <input
              type="checkbox"
              checked={includeReports}
              onChange={(event) => setIncludeReports(event.target.checked)}
              className="accent-[var(--accent)]"
            />
            附带 shot-list.md / qa.md（默认关闭）
          </label>
          <Button size="sm" variant="ghost" onClick={() => void copyReport()}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制' : '复制交付报告'}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-line bg-panel p-3">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-accent" />
          <span className="text-xs font-semibold text-ink">交付报告</span>
        </div>
        <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-subtle/30 p-3 text-[11px] leading-relaxed text-ink-2">
          {report}
        </pre>
      </div>

      <div className="flex flex-col gap-2">
        {project.shots.map((shot, index) => {
          const status = shotTaskStatus(shot, shot.taskId ? tasks[shot.taskId] : undefined)
          const verdict = shot.manualApproved ? '人工通过' : shot.qa?.verdict ?? '未质检'
          const tone =
            status !== 'done'
              ? 'muted'
              : shot.manualApproved || shot.qa?.verdict === 'pass'
                ? 'success'
                : shot.qa?.verdict === 'fail'
                  ? 'danger'
                  : 'warn'
          return (
            <div
              key={shot.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2"
            >
              <span className="text-[11px] tabular-nums text-ink-3">{String(index + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-ink">{shot.theme || '未命名'}</span>
              <span className="hidden max-w-[40%] truncate text-[10px] text-ink-3 sm:block">
                {buildShotFilename(index, shot.theme || '未命名')}
              </span>
              {status === 'done' && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void downloadRendered(shot.id, index, shot.theme)}
                >
                  下载成品
                </Button>
              )}
              <Badge tone={tone}>{status === 'done' ? verdict : '未完成'}</Badge>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <Button variant="ghost" onClick={() => illustrationStore.setActiveStep(4)}>
          <ArrowLeft className="h-3.5 w-3.5" /> 回到检查与迭代
        </Button>
        <span className="text-[10px] text-ink-3">
          默认不覆盖历史；重生成会产生新任务，旧图仍可在历史里找到。
        </span>
      </div>
    </div>
  )
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'success' | 'warn' | 'danger' | 'muted'
}) {
  const color =
    tone === 'success'
      ? 'text-success'
      : tone === 'warn'
        ? 'text-warn'
        : tone === 'danger'
          ? 'text-danger'
          : 'text-ink-2'
  return (
    <div className="rounded-lg border border-line bg-subtle/30 px-2.5 py-2">
      <div className={`text-lg font-semibold tabular-nums ${color}`}>{value}</div>
      <div className="text-[10px] text-ink-3">{label}</div>
    </div>
  )
}
