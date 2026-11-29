import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Loader2,
  WandSparkles,
  X,
} from 'lucide-react'
import { reverseStore, useReverseStore } from '../../store/reverseStore'
import { store } from '../../store/store'
import { illustrationStore } from '../../store/illustrationStore'
import { buildGroupSectionPrompt, groupPromptWarnings } from '../../lib/group-generation'
import { Badge, Button } from '../ui'

async function copyText(value: string): Promise<boolean> {
  if (!value.trim()) return false
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

export function GroupPlanPanel() {
  const {
    project,
    ipLibrary,
    articleGenerating,
    articleError,
    articleWarning,
    visualsGenerating,
    visualsError,
    visualsWarning,
    groupReversing,
    reversingCount,
    useIpReference,
  } = useReverseStore()
  const plan = project?.groupPlan
  const selectedIp = ipLibrary.find((ip) => ip.id === project?.selectedIpId)
  const ipReady = !!selectedIp && (!!selectedIp.sheetBlob || !!selectedIp.templateId)
  const [keywords, setKeywords] = useState(() => plan?.keywords ?? '')
  const [copied, setCopied] = useState(false)
  const [handoffBusy, setHandoffBusy] = useState(false)

  useEffect(() => {
    setKeywords(project?.groupPlan?.keywords ?? '')
    // 只在新方案产生时回填；编辑正文/画面不应打断关键词输入
  }, [project?.groupPlan?.createdAt, project?.groupPlan?.keywords])

  if (!project?.sharedPrompt?.trim()) {
    return (
      <section id="group-step-3" className="mt-4 rounded-xl border border-dashed border-line bg-panel/40 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-subtle text-[11px] text-ink-3">3</span>
          写文案与画面
        </div>
        <p className="mt-2 text-[11px] text-ink-3">先完成第 2 步「定风格与 IP」，再用关键词生成文章和每段画面方案。</p>
      </section>
    )
  }

  const styleVersionOk = project.stylePromptVersion === 2
  const busy = articleGenerating || visualsGenerating || groupReversing || reversingCount > 0
  const keywordChanged = !!plan && keywords.trim() !== plan.keywords.trim()
  const canGenerateArticle = !!keywords.trim() && styleVersionOk && !busy
  const articleLabel = articleGenerating ? '生成中…' : plan ? '重新生成完整文章' : '生成完整文章'
  const hasArticle = !!plan?.article.trim() && plan.sections.length > 0
  const hasVisuals = !!plan?.visualsGeneratedAt &&
    plan.promptVersion === 3 &&
    !!plan.imageSeriesTitle?.trim() &&
    plan.sections.every((section) => !!section.imagePrompt.trim() && !!section.imageText.trim())
  const needsTextUpgrade = !!plan?.visualsGeneratedAt && !hasVisuals
  const visualsStale = !!plan && hasVisuals && (
    (!!plan.articleUpdatedAt && !!plan.visualsGeneratedAt && plan.visualsGeneratedAt < plan.articleUpdatedAt) ||
    (!!plan.ipId && selectedIp?.id !== plan.ipId) ||
    (!!plan.visualsGeneratedAt && !!selectedIp && selectedIp.updatedAt > plan.visualsGeneratedAt) ||
    (!!project.styleUpdatedAt && project.styleUpdatedAt > plan.createdAt)
  )
  const styleChangedAfterPlan = !!plan && !!project.styleUpdatedAt && project.styleUpdatedAt > plan.createdAt
  const canGenerateVisuals = hasArticle && styleVersionOk && ipReady && !busy && !styleChangedAfterPlan
  const canNext = hasArticle && hasVisuals && !visualsStale && !busy

  const copyStyle = async () => {
    if (plan && (await copyText(plan.groupPrompt))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  const next = () => {
    document.getElementById('group-step-4')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const runHandoff = async () => {
    if (!plan || handoffBusy) return
    setHandoffBusy(true)
    try {
      const created = await reverseStore.handoffToIllustration()
      if (!created) return
      store.setWorkspace('manga')
      await illustrationStore.generatePlan()
    } finally {
      setHandoffBusy(false)
    }
  }

  const openHandoffProject = async () => {
    if (!plan?.illustrationProjectId) return
    await illustrationStore.openProject(plan.illustrationProjectId)
    store.setWorkspace('manga')
  }

  return (
    <section id="group-step-3" className="mt-4 rounded-xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">3</span>
            <h3 className="text-xs font-semibold text-ink">写文案与画面</h3>
            <Badge
              tone={
                articleGenerating || visualsGenerating
                  ? 'accent'
                  : plan?.outputMode === 'xiaohei'
                    ? plan.illustrationProjectId
                      ? 'success'
                      : 'warn'
                    : canNext
                      ? 'success'
                      : plan
                        ? 'warn'
                        : 'muted'
              }
            >
              {articleGenerating
                ? '生成文章中'
                : visualsGenerating
                  ? '生成画面中'
                  : plan?.outputMode === 'xiaohei'
                    ? plan.illustrationProjectId
                      ? '配图项目已创建'
                      : '可创建配图'
                    : canNext
                      ? '已完成'
                      : needsTextUpgrade
                        ? '待补文案'
                        : plan
                          ? '待补画面方案'
                          : '待开始'}
            </Badge>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
            {plan?.outputMode === 'xiaohei'
              ? '先生成完整文章；再一键创建配图项目，用小黑 shot list 出图。原创 IP 可选。'
              : '先生成完整文章；再基于最终分段和原创 IP，生成每段图上短句、中文画面提示和英文单幅画面 Prompt。'}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {(articleGenerating || visualsGenerating) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => (articleGenerating ? reverseStore.cancelGroupArticle() : reverseStore.cancelGroupVisuals())}
            >
              <X className="h-3.5 w-3.5" /> 取消
            </Button>
          )}
        </div>
      </div>

      {!styleVersionOk && (
        <div className="mt-3 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
          当前风格总结是旧版，包含原角色/场景。请回到第 2 步重新一起反推。
        </div>
      )}
      {(articleError || articleWarning) && (
        <div className={`mt-3 rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${articleError ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}>
          {articleError || articleWarning}
        </div>
      )}
      {(visualsError || visualsWarning) && (
        <div className={`mt-3 rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${visualsError ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}>
          {visualsError || visualsWarning}
        </div>
      )}
      {visualsStale && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>正文、分段、风格或 IP 已变化，当前画面方案过期。请重新生成画面方案后再出图。</span>
        </div>
      )}
      {needsTextUpgrade && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>旧画面方案缺少图上文案或系列标题。文章会保留，直接点「补充图上文案」重新生成画面方案即可。</span>
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-[11px] font-medium text-ink-2">新主题 / 关键词</span>
          <input
            value={keywords}
            disabled={busy}
            onChange={(event) => setKeywords(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canGenerateArticle) {
                void reverseStore.generateGroupArticle(keywords)
              }
            }}
            placeholder="例如：普通人如何在低谷期重建生活秩序"
            className="p-2.5 text-[12px]"
          />
          {keywordChanged && <span className="text-[10px] text-warn">关键词已修改，点“重新生成完整文章”后才会更新。</span>}
        </label>
        <Button
          variant="primary"
          size="sm"
          disabled={!canGenerateArticle}
          title={
            !styleVersionOk
              ? '先完成纯风格反推'
              : !keywords.trim()
                ? '先输入新主题/关键词'
                : busy
                  ? '正在生成，请稍候'
                  : undefined
          }
          onClick={() => void reverseStore.generateGroupArticle(keywords)}
        >
          {articleGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />}
          {articleLabel}
        </Button>
      </div>

      {plan && (
        <div className="mt-4 space-y-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-ink-3">
              本方案关键词：<span className="text-ink-2">{plan.keywords || '未记录'}</span>
            </div>
            <Badge tone="accent">
              {plan.outputMode === 'xiaohei'
                ? '小黑 shot list · 4-8 张（按认知锚点）'
                : `将生成 ${plan.sections.length} 张图（每段 1 张）`}
            </Badge>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-ink-2">新文章标题</span>
            <input
              value={plan.title}
              disabled={busy}
              onChange={(event) => reverseStore.updateGroupPlan({ title: event.target.value })}
              className="p-2.5 text-[12px]"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-ink-2">新文章正文</span>
            <textarea
              value={plan.article}
              disabled={busy}
              onChange={(event) => reverseStore.updateGroupPlan({ article: event.target.value })}
              className="min-h-40 w-full resize-y p-2.5 text-[12px] leading-relaxed"
            />
            <span className="text-[10px] text-ink-3">
              文章只保留原文文案风格，不写 IP；修改正文后，配图工作区会提示上游已更新，可在那里一键同步。
            </span>
          </label>

          {plan.outputMode === 'xiaohei' ? (
            <div className="rounded-lg border border-accent/40 bg-accent-soft/40 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-ink">生成小黑配图并打开</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-2">
                    反推只负责文案风格、新文章和 IP。shot list、生成、QA 和导出都在正文配图工作区完成；
                    最终画面使用小黑视觉 DNA，你的 IP 只替换角色。
                  </p>
                </div>
                <Badge tone={plan.illustrationProjectId ? 'success' : 'accent'}>
                  {plan.illustrationProjectId ? '已创建配图项目' : '可创建'}
                </Badge>
              </div>

              <div className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] leading-relaxed text-ink-3 sm:grid-cols-2">
                <div>主角：{selectedIp ? `${selectedIp.name} · ${selectedIp.specVersion}` : '小黑（默认）'}</div>
                <div>来源：{project?.sourceNote?.title || '未记录'}</div>
                <div>新文章：{plan.article.length} 字</div>
                <div>小红书正文：{project?.sourceNote?.desc ? `${project.sourceNote.desc.length} 字` : '未读取'}</div>
              </div>

              <div className="mt-2 rounded-lg bg-panel/60 px-2.5 py-2 text-[10px] leading-relaxed text-ink-3">
                小红书视觉风格只做选题/结构参考，不进入最终 Prompt；正文配图会重新生成 4-8 条 shot list。
                之后改反推文章，配图工作区会提示上游已更新，可以一键同步，不需要重新创建项目。
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {plan.illustrationProjectId ? (
                  <>
                    <Button variant="primary" size="sm" onClick={() => void openHandoffProject()}>
                      打开配图项目 <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={handoffBusy}
                      onClick={() =>
                        store.requestConfirm({
                          title: '新建配图项目',
                          message: '会基于当前文章新建一个配图项目；旧项目保留。',
                          confirmText: '新建',
                          run: () => void runHandoff(),
                        })
                      }
                    >
                      重新创建
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={handoffBusy || !plan.article.trim()}
                    onClick={() => void runHandoff()}
                  >
                    {handoffBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />}
                    {handoffBusy ? '正在创建并生成 shot list…' : '生成小黑配图并打开'}
                  </Button>
                )}
                {!ipReady && (
                  <Button variant="ghost" size="sm" onClick={() => reverseStore.openIpLibrary()}>
                    选原创 IP（可选）
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
          <div className="rounded-lg border border-line bg-subtle/30 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-ink-2">图上文案</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-3">
              每张图顶部显示系列标题，下方显示这一段的短句；文字由模型直接画进图里，不加额外文字。
            </p>
            <label className="mt-2 flex flex-col gap-1.5">
              <span className="text-[10px] font-medium text-ink-3">系列标题（整组固定）</span>
              <input
                value={plan.imageSeriesTitle ?? ''}
                disabled={busy}
                onChange={(event) => reverseStore.updateGroupPlan({ imageSeriesTitle: event.target.value })}
                placeholder="例如：家庭渐好七迹象"
                className="p-2 text-[11px]"
              />
            </label>
            <div className="mt-1 text-[10px] text-ink-3">
              图上预览：{plan.imageSeriesTitle?.trim() ? `《${plan.imageSeriesTitle.trim()}》` : '《未填写》'}
            </div>
          </div>

          <div className="rounded-lg border border-line bg-subtle/30 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-ink-2">画面方案</span>
                  <Badge tone={hasVisuals && !visualsStale ? 'success' : hasVisuals || needsTextUpgrade ? 'warn' : 'muted'}>
                    {hasVisuals ? (visualsStale ? '已过期' : '已就绪') : needsTextUpgrade ? '待补文案' : '待生成'}
                  </Badge>
                  <span className="text-[11px] text-ink-3">
                    {ipReady ? `主角：${selectedIp.name}` : '还没有选择已冻结的 IP 原型'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-ink-3">
                  每段一张单幅插画；IP 只做画面主角，不进入文章正文。
                </div>
              </div>
              <div className="flex gap-2">
                {!ipReady && (
                  <Button variant="ghost" size="xs" onClick={() => reverseStore.openIpLibrary()}>
                    选择 IP
                  </Button>
                )}
                <Button
                  variant={hasVisuals ? 'default' : 'primary'}
                  size="sm"
                  disabled={!canGenerateVisuals}
                  title={
                    !hasArticle
                      ? '先生成完整文章'
                      : !ipReady
                        ? '先在 IP 库冻结并选择 vN 原型'
                        : styleChangedAfterPlan
                          ? '风格已修改，请先重新生成完整文章'
                          : busy
                            ? '正在生成，请稍候'
                            : undefined
                  }
                  onClick={() => void reverseStore.generateGroupVisuals()}
                >
                  {visualsGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />}
                  {hasVisuals ? '重新生成画面方案' : needsTextUpgrade ? '补充图上文案' : '生成画面方案'}
                </Button>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-ink-2">分段、画面提示与英文 Prompt</span>
              <span className="text-[11px] text-ink-3">一段一张图 · 画面 Prompt 是生图依据</span>
            </div>
            <div className="space-y-2">
              {plan.sections.map((section, index) => {
                const compiled = selectedIp
                  ? buildGroupSectionPrompt({
                      stylePrompt: plan.groupPrompt,
                      seriesTitle: plan.imageSeriesTitle ?? '',
                      ip: selectedIp,
                      section,
                      index,
                      total: plan.sections.length,
                      useIpReference,
                    })
                  : ''
                const warnings = groupPromptWarnings(
                  plan.groupPrompt,
                  section.imagePrompt,
                  compiled,
                  plan.imageSeriesTitle ?? '',
                  section.imageText,
                )
                return (
                  <div key={section.id} className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-medium text-ink-2">
                        {index + 1}. {section.title || `第 ${index + 1} 段`}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {section.taskId && <Badge tone="success">已提交组图</Badge>}
                        <span className="text-[10px] text-ink-3">{section.imagePrompt.length} 字符</span>
                      </div>
                    </div>
                    <div className="mt-2 grid gap-2 lg:grid-cols-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-medium text-ink-3">段落标题（可编辑）</span>
                        <input
                          value={section.title}
                          disabled={busy}
                          onChange={(event) => reverseStore.updateGroupSection(section.id, { title: event.target.value })}
                          className="p-2 text-[11px]"
                        />
                        <span className="mt-1 text-[10px] font-medium text-ink-3">段落正文（可编辑）</span>
                        <textarea
                          value={section.text}
                          disabled={busy}
                          onChange={(event) => reverseStore.updateGroupSection(section.id, { text: event.target.value })}
                          className="min-h-24 w-full resize-y p-2 text-[11px] leading-relaxed"
                        />
                      </label>
                      <div className="flex flex-col gap-1">
                        <label className="flex flex-col gap-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-medium text-ink-3">
                            <span>图上短句（模型直接画进图里）</span>
                            <span>{section.imageText.length} 字</span>
                          </span>
                          <input
                            value={section.imageText}
                            disabled={busy}
                            onChange={(event) => reverseStore.updateGroupSection(section.id, { imageText: event.target.value })}
                            placeholder="例如：家渐好，必有话暖"
                            className="p-2 text-[11px]"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-ink-3">中文画面提示（给用户检查图文对应）</span>
                          <textarea
                            value={section.imageHint}
                            disabled={busy}
                            onChange={(event) => reverseStore.updateGroupSection(section.id, { imageHint: event.target.value })}
                            placeholder="等待生成画面方案…"
                            className="min-h-16 w-full resize-y p-2 text-[11px] leading-relaxed"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-ink-3">英文画面 Prompt（进入生图）</span>
                          <textarea
                            value={section.imagePrompt}
                            disabled={busy}
                            onChange={(event) => reverseStore.updateGroupSection(section.id, { imagePrompt: event.target.value })}
                            placeholder="等待生成画面方案…"
                            className="min-h-24 w-full resize-y p-2 text-[11px] leading-relaxed"
                          />
                        </label>
                        {warnings.length > 0 && (
                          <div className="text-[10px] leading-relaxed text-warn">{warnings.join('；')}</div>
                        )}
                      </div>
                    </div>
                    <details className="mt-2 rounded border border-line bg-panel/50 px-2 py-1.5">
                      <summary className="cursor-pointer text-[10px] font-medium text-ink-3">
                        最终生图 Prompt 预览
                      </summary>
                      <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-ink-2">
                        {compiled || '选择原创 IP 后显示'}
                      </pre>
                    </details>
                  </div>
                )
              })}
            </div>
          </div>

          <details className="rounded-lg border border-line bg-subtle/30 px-2.5 py-2">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-[11px] font-medium text-ink-2">
              <span>本次使用的纯风格 Prompt（同步自第 2 步）</span>
              <Button
                variant="ghost"
                size="xs"
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  void copyStyle()
                }}
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? '已复制' : '复制'}
              </Button>
            </summary>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-ink-3">
              {plan.groupPrompt || '（空）'}
            </pre>
          </details>
            </>
          )}
        </div>
      )}

      {plan?.outputMode !== 'xiaohei' && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <span className="text-[11px] text-ink-3">
            {!hasArticle
              ? '先生成完整文章'
              : needsTextUpgrade
                ? '旧方案缺少图上文案，点「补充图上文案」'
                : !hasVisuals
                  ? '文章已生成，继续生成画面方案'
                  : visualsStale
                    ? '画面方案已过期，请重新生成'
                    : '文章与画面方案已就绪'}
          </span>
          <div className="flex items-center gap-2">
            {plan && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => reverseStore.updateGroupPlan({ outputMode: 'xiaohei' })}
              >
                改用小黑配图
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={!canNext}
              title={!canNext ? '先完成文章和画面方案，并处理过期提示' : undefined}
              onClick={next}
            >
              下一步：确认并出图 <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
