/** 第 4 步：检查与迭代。原样展示 QA 清单，自动质检只做辅助，最终人工确认。 */
import { useState } from 'react'
import { AlertTriangle, Check, Eye, Loader2, ShieldCheck, Sparkles } from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { useStore } from '../../store/store'
import { AsyncImage } from '../viewer'
import { Badge, Button } from '../ui'
import {
  XIAOHEI_NOTEXT_QA_FAILURE_SIGNALS,
  XIAOHEI_NOTEXT_QA_ITERATIONS,
  XIAOHEI_NOTEXT_QA_MUST_PASS,
  XIAOHEI_QA_FAILURE_SIGNALS,
  XIAOHEI_QA_ITERATIONS,
  XIAOHEI_QA_MUST_PASS,
} from '../../lib/illustration/xiaohei'
import { shotImageKey, shotTaskStatus } from '../../lib/illustration/project'
import { qaIssueLabel } from '../../lib/illustration/qa-label'
import { ComposedShotModal, RenderedShotThumb } from './RenderedShotPreview'
import type { IllustrationShot, ImageRecord, TaskRecord } from '../../lib/types'

export function ReviewStep() {
  const { activeProjectId, projects, qaRunning, qaError } = useIllustrationStore()
  const { tasks, images } = useStore()
  const project = activeProjectId ? projects[activeProjectId] : undefined
  if (!project) return null

  const doneShots = project.shots.filter(
    (shot) => shotTaskStatus(shot, shot.taskId ? tasks[shot.taskId] : undefined) === 'done',
  )
  const doneIds = doneShots.map((shot) => shot.id)
  const runningCount = Object.values(qaRunning).filter(Boolean).length
  const noText = project.template === 'single-caption-v1'
  const mustPass = noText ? XIAOHEI_NOTEXT_QA_MUST_PASS : XIAOHEI_QA_MUST_PASS
  const failureSignals = noText ? XIAOHEI_NOTEXT_QA_FAILURE_SIGNALS : XIAOHEI_QA_FAILURE_SIGNALS
  const iterations = noText ? XIAOHEI_NOTEXT_QA_ITERATIONS : XIAOHEI_QA_ITERATIONS

  const openPreview = (shotId: string) => {
    const index = doneIds.indexOf(shotId)
    if (index >= 0) illustrationStore.openLightbox(doneIds, index)
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-4">
      <div className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-ink">第 4 步 · 检查与迭代</div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              自动质检把同一份清单交给视觉模型逐条判断；最终是否通过由你确认。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
              <input
                type="checkbox"
                checked={project.autoQa}
                onChange={(event) => illustrationStore.setAutoQa(event.target.checked)}
                className="accent-[var(--accent)]"
              />
              新图自动质检
            </label>
            <Button
              variant="primary"
              size="sm"
              disabled={runningCount > 0 || doneShots.length === 0}
              onClick={() => void illustrationStore.runQaAll()}
            >
              {runningCount > 0 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              {runningCount > 0 ? `质检中 ${runningCount}` : '一键质检全部'}
            </Button>
          </div>
        </div>

        {qaError && (
          <div className="mt-3 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
            {qaError}
          </div>
        )}

        <details className="mt-3 rounded-lg border border-line bg-subtle/30 px-3 py-2">
          <summary className="cursor-pointer text-[11px] font-medium text-ink-2">
            {noText
              ? `母版 QA 清单（${mustPass.length} 必过项 / ${failureSignals.length} 失败信号 / ${iterations.length} 迭代方法）`
              : `上游 QA 清单（${mustPass.length} 必过项 / ${failureSignals.length} 失败信号 / ${iterations.length} 迭代方法）`}
          </summary>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            <Checklist title="必过项" items={mustPass} />
            <Checklist title="失败信号" items={failureSignals} />
            <Checklist title="迭代方法" items={iterations} />
          </div>
        </details>
      </div>

      {project.shots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-12 text-center text-xs text-ink-3">
          还没有配图。先完成前面的步骤。
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {project.shots.map((shot, index) => (
            <ShotQaCard
              key={shot.id}
              shot={shot}
              index={index}
              task={shot.taskId ? tasks[shot.taskId] : undefined}
              image={(() => {
                const task = shot.taskId ? tasks[shot.taskId] : undefined
                const imageId = task?.imageIds[0]
                return imageId ? images[imageId] : undefined
              })()}
              running={!!qaRunning[shot.id]}
              composed={noText}
              onPreview={() => openPreview(shot.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function Checklist({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div>
      <div className="text-[10px] font-semibold text-ink-2">{title}</div>
      <ul className="mt-1 space-y-1 text-[10px] leading-relaxed text-ink-3">
        {items.map((item) => (
          <li key={item}>· {item}</li>
        ))}
      </ul>
    </div>
  )
}

function ShotQaCard({
  shot,
  index,
  task,
  image,
  running,
  composed,
  onPreview,
}: {
  shot: IllustrationShot
  index: number
  task?: TaskRecord
  image?: ImageRecord
  running: boolean
  /** 无字模板：界面展示合成后的成品，而不是 AI 原图 */
  composed: boolean
  onPreview: () => void
}) {
  const [titleText, setTitleText] = useState('')
  const [composedOpen, setComposedOpen] = useState(false)
  const status = shotTaskStatus(shot, task)
  const imageId = task?.imageIds[0]
  const currentKey = shotImageKey(task, image)
  const composedRevision = `${currentKey ?? ''}|${shot.theme}|${shot.coreIdea}|${shot.labels.join('|')}`
  const qa = shot.qa
  const stale = !!qa && !!currentKey && qa.imageKey !== currentKey
  const fix = qa?.fix
  const needsTitle = fix?.type === 'edit-remove-title'

  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-start gap-3">
        <button
          type="button"
          onClick={() => {
            if (status !== 'done') return
            // 成品模式优先看合成后的效果，原图走「查看原图」
            if (composed) setComposedOpen(true)
            else onPreview()
          }}
          className="h-24 w-40 shrink-0 overflow-hidden rounded-lg border border-line bg-subtle"
        >
          {status === 'done' && imageId ? (
            composed ? (
              <RenderedShotThumb
                shotId={shot.id}
                revision={composedRevision}
                className="h-full w-full object-contain"
              />
            ) : (
              <ShotThumb imageId={imageId} />
            )
          ) : (
            <div className="flex h-full items-center justify-center text-[10px] text-ink-3">
              {status === 'done' ? '图片已删除' : '未生成'}
            </div>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">
              {index + 1}
            </span>
            <span className="text-xs font-medium text-ink">{shot.theme || '未命名'}</span>
            {shot.manualApproved ? (
              <Badge tone="success">人工通过</Badge>
            ) : qa ? (
              <Badge tone={qa.verdict === 'pass' ? 'success' : qa.verdict === 'warn' ? 'warn' : 'danger'}>
                {qa.verdict}
              </Badge>
            ) : (
              <Badge tone="muted">未质检</Badge>
            )}
            {stale && <Badge tone="warn">质检已过期</Badge>}
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-ink-3">{shot.coreIdea || '（缺核心意思）'}</div>

          {qa && !stale && qa.issues.length > 0 && (
            <div className="mt-2 space-y-1">
              {qa.issues.map((issue, issueIndex) => (
                <div
                  key={`${issue.item}:${issueIndex}`}
                  className="rounded-md bg-warn-soft px-2 py-1.5 text-[10px] leading-relaxed text-warn"
                >
                  <div>
                    <span className="font-medium">[{issue.severity}]</span> {qaIssueLabel(issue)}
                  </div>
                  {issue.message && issue.message !== issue.item && (
                    <div className="mt-0.5">问题：{issue.message}</div>
                  )}
                  {issue.evidence && <div className="mt-0.5">证据：{issue.evidence}</div>}
                </div>
              ))}
            </div>
          )}

          {qa?.fix && qa.fix.type !== 'none' && !stale && (
            <div className="mt-2 rounded-md border border-line bg-subtle/30 px-2 py-1.5 text-[10px] leading-relaxed text-ink-2">
              <div className="font-medium">修复建议：{qa.fix.type}</div>
              <div className="text-ink-3">{qa.fix.instruction || '按上游清单迭代'}</div>
            </div>
          )}

          {needsTitle && !stale && (
            <div className="mt-2">
              <input
                value={titleText}
                onChange={(event) => setTitleText(event.target.value)}
                placeholder="输入左上角要删除的标题原文，例如：流程图"
                className="h-8 w-full max-w-xs px-2 text-[11px]"
              />
              <div className="mt-1 text-[10px] text-ink-3">去标题 Prompt 需要这段原文，避免误删其他内容。</div>
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              disabled={running || status !== 'done'}
              onClick={() => void illustrationStore.runQa(shot.id)}
            >
              {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
              {qa ? '重新质检' : '质检'}
            </Button>
            {qa?.fix && qa.fix.type !== 'none' && (
              <Button
                size="xs"
                disabled={running || stale || (needsTitle && !titleText.trim())}
                onClick={() =>
                  void illustrationStore.applyQaFix(shot.id, needsTitle ? titleText : undefined)
                }
              >
                <Sparkles className="h-3 w-3" /> 按建议修复
              </Button>
            )}
            <Button
              size="xs"
              variant={shot.manualApproved ? 'default' : 'ghost'}
              disabled={status !== 'done'}
              onClick={() =>
                illustrationStore.updateShot(shot.id, { manualApproved: !shot.manualApproved })
              }
            >
              <Check className="h-3 w-3" /> {shot.manualApproved ? '取消人工通过' : '人工通过'}
            </Button>
            {status === 'done' && (
              <Button size="xs" variant="ghost" onClick={onPreview}>
                <Eye className="h-3 w-3" /> 查看原图
              </Button>
            )}
            {composed && status === 'done' && (
              <Button size="xs" variant="default" onClick={() => setComposedOpen(true)}>
                <Eye className="h-3 w-3" /> 成品预览
              </Button>
            )}
            {shot.manualApproved && qa?.verdict === 'fail' && (
              <span className="flex items-center gap-1 text-[10px] text-warn">
                <AlertTriangle className="h-3 w-3" /> 人工覆盖了自动质检结论
              </span>
            )}
          </div>
        </div>
      </div>

      <ComposedShotModal
        open={composedOpen}
        shotId={shot.id}
        revision={composedRevision}
        onClose={() => setComposedOpen(false)}
      />
    </div>
  )
}

function ShotThumb({ imageId }: { imageId: string }) {
  const { images } = useStore()
  const image = images[imageId]
  if (!image) return <div className="flex h-full items-center justify-center text-[10px] text-ink-3">加载中</div>
  return (
    <AsyncImage
      blob={image.thumbBlob ?? image.blob}
      alt="配图缩略图"
      className="h-full w-full object-cover"
    />
  )
}
