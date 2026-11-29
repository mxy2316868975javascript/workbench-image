import { useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Loader2,
  ScanSearch,
  UserRound,
  X,
} from 'lucide-react'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { AnalysisDetails } from './AnalysisDetails'
import { Badge, Button } from '../ui'
import { AsyncImage } from '../viewer'

async function copyText(value: string): Promise<boolean> {
  if (!value.trim()) return false
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

export function SharedStylePanel() {
  const {
    project,
    ipLibrary,
    groupReversing,
    groupError,
    groupWarning,
    reversingCount,
    articleGenerating,
    visualsGenerating,
    effectiveModel,
    effectiveModelSource,
  } = useReverseStore()
  const [copied, setCopied] = useState(false)
  const itemCount = project?.items.length ?? 0
  const sharedPrompt = project?.sharedPrompt ?? ''
  const hasStyle = !!sharedPrompt.trim()
  const styleVersionOk = project?.stylePromptVersion === 2
  const styleHasLayout = /(two-panel|split[- ]layout|multi-panel|comic page|each panel|panel layout|分格|拼图|多格|上下分镜|左右分镜)/i.test(sharedPrompt)
  const selectedIp = ipLibrary.find((ip) => ip.id === project?.selectedIpId)
  const ipReady = !!selectedIp && (!!selectedIp.sheetBlob || !!selectedIp.templateId)
  const modelLabel = effectiveModel
    ? `${effectiveModel} · ${effectiveModelSource === 'text' ? '文本端点' : '视觉端点'}`
    : '未配置反推模型'

  if (itemCount === 0) {
    return (
      <section id="group-step-2" className="mt-4 rounded-xl border border-dashed border-line bg-panel/40 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-subtle text-[11px] text-ink-3">2</span>
          定风格与 IP
        </div>
        <p className="mt-2 text-[11px] text-ink-3">先在第 1 步导入笔记图片，再一起分析原文风格并选择原创 IP。</p>
      </section>
    )
  }

  const copyPrompt = async () => {
    if (await copyText(sharedPrompt)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  const next = () => {
    document.getElementById('group-step-3')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const busy = groupReversing || articleGenerating || visualsGenerating
  // IP 不再阻塞主链路；没选原创 IP 时后续统一用小黑
  const canNext = hasStyle && styleVersionOk && !busy

  return (
    <section id="group-step-2" className="mt-4 rounded-xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">2</span>
            <h3 className="text-xs font-semibold text-ink">定风格与 IP</h3>
            <Badge tone={groupReversing ? 'accent' : hasStyle ? 'success' : 'muted'}>
              {groupReversing ? '一起反推中' : hasStyle ? '风格已就绪' : '待完成'}
            </Badge>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
            一起反推只保留纯视觉风格；再选一个原创 IP 作为后续每张图的画面主角。原笔记角色不会进入新图。
          </p>
          <p className={`mt-1 text-[11px] ${effectiveModel ? 'text-ink-3' : 'text-warn'}`}>
            当前反推模型：{modelLabel}
          </p>
          {effectiveModelSource === 'text' && (
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              当前用文本端点兜底。如果一起反推提示网关超时或模型拒收图片，请先在
              <button
                type="button"
                className="mx-0.5 text-accent underline underline-offset-2"
                onClick={() => reverseStore.openSettings()}
              >
                反推设置
              </button>
              里点「测试图片输入」，或配置视觉模型。
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {groupReversing ? (
            <Button variant="ghost" size="sm" onClick={() => reverseStore.cancelGroupReverse()}>
              <X className="h-3.5 w-3.5" /> 取消
            </Button>
          ) : (
            <Button
              variant="default"
              size="sm"
              disabled={!!reversingCount || articleGenerating || visualsGenerating}
              title={reversingCount ? '正在逐张反推，请稍候' : busy ? '正在生成文案，请稍候' : undefined}
              onClick={() => void reverseStore.reverseTogether()}
            >
              <ScanSearch className="h-3.5 w-3.5" /> {hasStyle ? '重新一起反推' : '一起反推'}
            </Button>
          )}
        </div>
      </div>

      {(groupError || groupWarning) && (
        <div className={`mt-3 whitespace-pre-line break-words rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${groupError ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}>
          {groupError || groupWarning}
        </div>
      )}

      {hasStyle && !styleVersionOk && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>这是旧版风格总结，可能包含原笔记角色和场景。请点「重新一起反推」，生成纯视觉风格后再继续。</span>
        </div>
      )}

      {hasStyle && (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <label className="flex flex-col gap-1.5 lg:col-span-2">
            <span className="flex items-center justify-between gap-2 text-[11px] font-medium text-ink-2">
              <span>纯视觉风格 Prompt（仅参考；最终画面按小黑视觉 DNA）</span>
              <Button variant="ghost" size="xs" onClick={() => void copyPrompt()}>
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? '已复制' : '复制'}
              </Button>
            </span>
            <textarea
              value={sharedPrompt}
              disabled={groupReversing}
              onChange={(event) => reverseStore.updateSharedPrompt(event.target.value)}
              className="min-h-28 w-full resize-y p-2.5 text-[12px] leading-relaxed"
            />
            <span className="text-[10px] text-ink-3">只用于理解原笔记的画面节奏和选题结构；转到正文配图后不会进入最终 Prompt，画面统一按小黑视觉 DNA。不要写分格、拼图或每格标题，角色和场景由你的 IP 与新文章决定。</span>
            {styleHasLayout && (
              <span className="text-[10px] leading-relaxed text-warn">
                检测到分格 / 每格排版词；生图时会忽略这些指令，但建议删掉后再重新生成文章和画面，避免风格漂移。
              </span>
            )}
          </label>
          {project?.sourceNote?.desc && (
            <details className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2 lg:col-span-2">
              <summary className="cursor-pointer text-[11px] font-medium text-ink-2">
                小红书笔记正文（只做文案风格参考，不直接作为新文章）
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-ink-2">
                {project.sourceNote.desc}
              </pre>
            </details>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-ink-2">原文文案风格总结</span>
            <textarea
              value={project?.articleStyle ?? ''}
              disabled={groupReversing}
              onChange={(event) => reverseStore.updateStyleSummary({ articleStyle: event.target.value })}
              placeholder="标题套路、语气、段落节奏、结尾互动方式…"
              className="min-h-24 w-full resize-y p-2.5 text-[12px] leading-relaxed"
            />
          </label>
          <div className="flex flex-col gap-2">
            <details className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
              <summary className="cursor-pointer text-[11px] font-medium text-ink-2">原文文案（笔记正文优先，可修正，仅作语感参考）</summary>
              <textarea
                value={project?.sourceText ?? ''}
                disabled={groupReversing}
                onChange={(event) => reverseStore.updateStyleSummary({ sourceText: event.target.value })}
                className="mt-2 min-h-24 w-full resize-y p-2 text-[11px] leading-relaxed"
              />
            </details>
            <div className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
              <div className="mb-1 text-[11px] font-medium text-ink-2">原文分析（仅参考，不进入新图）</div>
              <AnalysisDetails analysis={project?.sharedAnalysis} />
            </div>
          </div>
        </div>
      )}

      <div className="mt-4 rounded-xl border border-line bg-subtle/30 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {selectedIp?.sheetBlob ? (
              <AsyncImage
                blob={selectedIp.sheetBlob}
                className="h-20 w-20 shrink-0 rounded-lg border border-line object-cover"
                alt={selectedIp.name}
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-line text-ink-3">
                <UserRound className="h-6 w-6 opacity-50" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-ink">原创 IP（可选）</span>
                {selectedIp ? (
                  <Badge tone={ipReady ? 'success' : 'warn'}>
                    {ipReady ? '已选为画面主角' : '未冻结原型'}
                  </Badge>
                ) : (
                  <Badge tone="muted">未选择，用小黑</Badge>
                )}
              </div>
              {selectedIp ? (
                <>
                  <div className="mt-1 text-[12px] font-medium text-ink">{selectedIp.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-3">
                    {selectedIp.brief || selectedIp.appearance || '还没有填写 IP 设定'}
                  </div>
                  {!ipReady && (
                    <div className="mt-1 text-[11px] text-warn">这个 IP 还没有冻结原型，先在 IP 库完成 vN，才能作为画面主角。</div>
                  )}
                </>
              ) : (
                <div className="mt-1 text-[11px] leading-relaxed text-ink-3">
                  不选也能继续：配图会使用小黑默认形象。只有需要保持固定原创角色时，才去 IP 库冻结一个 vN 原型。
                </div>
              )}
            </div>
          </div>
          <Button variant={selectedIp ? 'ghost' : 'primary'} size="sm" onClick={() => reverseStore.openIpLibrary()}>
            <UserRound className="h-3.5 w-3.5" />
            {selectedIp ? '管理 IP' : '选原创 IP（可选）'}
          </Button>
        </div>
      </div>

      {groupReversing && (
        <div className="mt-3 flex items-center gap-2 text-[11px] text-ink-3">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> 正在分析整组图片，通常需要 30 秒到几分钟；可以随时取消…
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <span className="text-[11px] text-ink-3">
          {!hasStyle
            ? '先一起反推生成纯风格'
            : !styleVersionOk
              ? '旧版风格需要重新反推'
              : ipReady
                ? '风格和 IP 已就绪'
                : '风格已就绪；未选 IP 时用小黑'}
        </span>
        <Button
          variant="primary"
          size="sm"
          disabled={!canNext}
          title={!canNext ? '先完成纯风格反推' : undefined}
          onClick={next}
        >
          下一步：写文案与画面 <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </section>
  )
}
