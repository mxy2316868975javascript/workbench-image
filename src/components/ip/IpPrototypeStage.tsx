/** 第 3 步：人物锁、原型候选、QA 和冻结 vN。 */
import { Check, GitBranch, Loader2, RefreshCw, Save, WandSparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import { useStoreSelector } from '../../store/store'
import { buildPrototypeGate, specLocksChanged } from '../../lib/ip-studio/contracts'
import { getIpStyle } from '../../lib/ip-studio/styles'
import { buildPrototypePrompt } from '../../lib/ip-studio/prompts'
import type { IpCharacterSpec, IpMutableField } from '../../lib/ip-studio/types'
import { AsyncImage } from '../viewer'
import { Badge, Button, Field, ProgressBar } from '../ui'
import { EmptyHint, GateList, PromptPreview, QaChecklist, StageCard, StatusBadge } from './IpShared'

function listText(values: string[]): string {
  return values.join('、')
}

function splitList(value: string): string[] {
  return value
    .split(/[,，、\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function IpPrototypeStage() {
  const project = useIpStudioSelector((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  )
  const photos = useIpStudioSelector((state) => state.photos)
  const assets = useIpStudioSelector((state) => state.assets)
  const [draft, setDraft] = useState<IpCharacterSpec | null>(null)
  const [freezeNote, setFreezeNote] = useState('')
  const [changeNote, setChangeNote] = useState('')

  const currentDraft = project ? project.specs.find((spec) => spec.id === project.currentDraftId) : undefined
  const activeFrozen = project ? project.specs.find((spec) => spec.id === project.activeSpecId) : undefined
  const sourceSpec = currentDraft

  useEffect(() => {
    setDraft(sourceSpec ? { ...sourceSpec } : null)
  }, [sourceSpec])

  const task = useStoreSelector((state) =>
    draft?.candidateTaskId ? state.tasks[draft.candidateTaskId] : undefined,
  )
  const taskImage = useStoreSelector((state) =>
    draft?.candidateTaskId
      ? (() => {
          const record = state.tasks[draft.candidateTaskId]
          const imageId = record?.imageIds.find((id) => state.images[id]?.status === 'done') ?? record?.imageIds[0]
          return imageId ? state.images[imageId] : undefined
        })()
      : undefined,
  )
  const candidate = draft?.candidateAssetId ? assets.find((asset) => asset.id === draft.candidateAssetId) : undefined
  const candidateQa = candidate?.qa
  // 冻结后仍允许补质检：快速创建会把 anchor 留为 pending
  const frozenAnchorId = activeFrozen?.approvedAnchor.assetId
  const frozenAnchor = frozenAnchorId ? assets.find((asset) => asset.id === frozenAnchorId) : undefined
  const frozenVerified = frozenAnchor?.qaStatus === 'pass'
  const running = task?.status === 'running'
  const done = task?.status === 'completed' || task?.status === 'partial'
  const model = useStoreSelector((state) => state.settings.model)
  const prompt =
    draft && project && project.brief.style.id !== 'legacy'
      ? buildPrototypePrompt({
          spec: draft,
          styleId: project.brief.style.id,
          brief: project.brief,
          photos,
          form: getIpStyle(project.brief.style.id).capabilities.defaultPrototype,
          background: getIpStyle(project.brief.style.id).defaults.background,
        })
      : ''
  const gateErrors =
    draft && project
      ? buildPrototypeGate({
          project,
          photos,
          spec: draft,
          hasImageModel: !!model.trim(),
        })
      : ['缺少 d1 草案']

  if (!project) return null

  if (!draft) {
    return (
      <div className="space-y-3">
        <StageCard title="没有可编辑的草案" description="当前 vN 已冻结。要修改人物锁，先派生 dN+1；旧 vN 和旧资产不会被覆盖。">
          <EmptyHint>
            {activeFrozen
              ? `当前生效 ${activeFrozen.versionLabel}，approved_anchor：${activeFrozen.approvedAnchor.file ?? '未设置'}。`
              : '当前没有 dN 草案，先回到简报阶段完成授权和照片。'}
          </EmptyHint>
          {activeFrozen && (
            <div className="mt-2 flex gap-1.5">
              <input
                value={changeNote}
                onChange={(event) => setChangeNote(event.target.value)}
                placeholder="变更说明，例如：头发不对"
                className="min-w-0 flex-1 p-2 text-[12px]"
              />
              <Button size="sm" variant="primary" onClick={() => void ipStudioStore.forkDraft(changeNote)}>
                <GitBranch className="h-3.5 w-3.5" /> 派生 dN+1
              </Button>
            </div>
          )}
        </StageCard>

        {activeFrozen && frozenAnchor && (
          <StageCard
            title={`锚点质检 · ${activeFrozen.versionLabel}`}
            description={
              frozenVerified
                ? '当前 approved_anchor 已通过全部 QA。'
                : '这个锚点还没有逐项质检（快速创建会保留为未质检）；补完后选 IP 弹窗的徽标会同步更新。'
            }
            actions={<Badge tone={frozenVerified ? 'success' : 'warn'}>{frozenVerified ? '已质检' : '未质检'}</Badge>}
          >
            <div className="flex flex-wrap items-start gap-3">
              <AsyncImage
                blob={frozenAnchor.blob}
                alt={activeFrozen.versionLabel}
                className="h-24 w-24 shrink-0 rounded-lg border border-line object-cover"
              />
              <div className="min-w-0 flex-1">
                <QaChecklist
                  qa={frozenAnchor.qa}
                  onChange={(qa) => void ipStudioStore.setAssetQa(frozenAnchor.id, qa)}
                />
              </div>
            </div>
          </StageCard>
        )}

        <VersionHistory />
      </div>
    )
  }

  const updateDraft = (patch: Partial<IpCharacterSpec>) => setDraft({ ...draft, ...patch })
  const saveDraft = async () => {
    await ipStudioStore.saveDraftSpec(draft)
  }

  return (
    <div className="space-y-3">
      <StageCard
        title={`人物锁 · ${draft.versionLabel}`}
        description="已确认人物的身份锁、视觉锁和禁止修改项优先于风格默认值。修改这些字段后需要重新冻结 vN+1。"
        actions={
          <>
            {activeFrozen && draft.kind === 'draft' && (
              <Badge tone="warn">
                从 {activeFrozen.versionLabel} 派生
              </Badge>
            )}
            <Button size="sm" variant="default" onClick={() => void saveDraft()}>
              <Save className="h-3.5 w-3.5" /> 保存草案
            </Button>
          </>
        }
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="脸型">
            <input value={draft.identityLock.faceShape} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, faceShape: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="年龄感" hint="仅在你主动填写时记录">
            <input value={draft.identityLock.ageImpression} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, ageImpression: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="发型 / 发色">
            <input value={draft.identityLock.hair} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, hair: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="眼睛 / 眼镜">
            <input value={draft.identityLock.eyesAndGlasses} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, eyesAndGlasses: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="肤色 / 腮红">
            <input value={draft.identityLock.skinAndBlush} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, skinAndBlush: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="标志性穿搭">
            <input value={draft.identityLock.outfit} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, outfit: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="配饰" hint="逗号分隔">
            <input value={listText(draft.identityLock.accessories)} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, accessories: splitList(e.target.value) } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="比例">
            <input value={draft.identityLock.proportions} onChange={(e) => updateDraft({ identityLock: { ...draft.identityLock, proportions: e.target.value } })} className="p-2 text-[12px]" placeholder="例如：2.5–3.5 头身" />
          </Field>
          <Field label="配色" hint="逗号分隔">
            <input value={listText(draft.visualLock.palette)} onChange={(e) => updateDraft({ visualLock: { ...draft.visualLock, palette: splitList(e.target.value) } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="线条 / 材质">
            <input value={draft.visualLock.lineMaterial} onChange={(e) => updateDraft({ visualLock: { ...draft.visualLock, lineMaterial: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="背景">
            <input value={draft.visualLock.background} onChange={(e) => updateDraft({ visualLock: { ...draft.visualLock, background: e.target.value } })} className="p-2 text-[12px]" />
          </Field>
          <Field label="禁止修改项" hint="逗号分隔">
            <input value={listText(draft.doNotChange)} onChange={(e) => updateDraft({ doNotChange: splitList(e.target.value) })} className="p-2 text-[12px]" />
          </Field>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['expression', 'pose', 'gesture', 'required_prop'] as IpMutableField[]).map((field) => (
            <label key={field} className="flex items-center gap-1 text-[11px] text-ink-2">
              <input
                type="checkbox"
                checked={draft.mutableFields.includes(field)}
                onChange={(event) =>
                  updateDraft({
                    mutableFields: event.target.checked
                      ? [...draft.mutableFields, field]
                      : draft.mutableFields.filter((item) => item !== field),
                  })
                }
              />
              {field}
            </label>
          ))}
        </div>
        <PromptPreview prompt={prompt} negativePrompt={draft.generationBaseline.negativePrompt} />
      </StageCard>

      <StageCard
        title="生成原型候选"
        description="参考图只用已标记可用的身份照片，最多 2 张。原型未确认前不生成表情包、动作包或换装包。"
        actions={
          <>
            <Button size="sm" variant="primary" disabled={running || gateErrors.length > 0} onClick={() => void ipStudioStore.submitPrototype()}>
              {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />}
              生成 {draft.versionLabel} 原型
            </Button>
            <Button size="sm" variant="default" disabled={!done || running} onClick={() => void ipStudioStore.adoptPrototypeCandidate()}>
              <Check className="h-3.5 w-3.5" /> 采用候选
            </Button>
          </>
        }
      >
        <GateList errors={gateErrors} />
        {running && task && (
          <div className="mt-2">
            <ProgressBar value={task.imageIds.length > 0 ? 30 : 10} />
            <div className="mt-1 flex items-center gap-1 text-[10px] text-ink-3">
              <Loader2 className="h-3 w-3 animate-spin" /> 正在生成 {draft.versionLabel} 原型…
            </div>
          </div>
        )}
        <div className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_220px]">
          <div className="rounded-xl border border-line bg-subtle/20 p-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-ink">候选图</span>
              <StatusBadge status={candidate?.qaStatus ?? (done ? 'pending' : task?.status ?? 'pending')} />
            </div>
            <div className="mt-1.5 flex min-h-40 items-center justify-center overflow-hidden rounded-lg bg-panel">
              {candidate ? (
                <AsyncImage blob={candidate.thumb} alt="原型候选" className="max-h-52 max-w-full object-contain" />
              ) : taskImage?.thumbBlob ? (
                <AsyncImage blob={taskImage.thumbBlob} alt="原型任务结果" className="max-h-52 max-w-full object-contain" />
              ) : (
                <span className="text-[11px] text-ink-3">还没有候选图</span>
              )}
            </div>
            {candidate && (
              <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-ink-3 sm:grid-cols-4">
                <span>{candidate.pixelSize[0]}×{candidate.pixelSize[1]}</span>
                <span>{candidate.alpha.actual ? '有透明像素' : '无透明像素'}</span>
                <span className="truncate">{candidate.sha256.slice(0, 12) || '无哈希'}</span>
                <span className="truncate">{candidate.file}</span>
              </div>
            )}
          </div>
          <div>
            {candidateQa && candidate ? (
              <QaChecklist qa={candidateQa} onChange={(qa) => void ipStudioStore.setCandidateQa(candidate.id, qa)} disabled={!!running} />
            ) : (
              <EmptyHint>采用候选图后，在这里逐项 QA。所有项通过才能冻结 v1。</EmptyHint>
            )}
          </div>
        </div>
      </StageCard>

      <StageCard
        title="确认并冻结 vN"
        description="只有你明确确认后，才把获批草案复制为 prototype-vN-r1.png，并把 approved_anchor 指向它。旧草案保留，不覆盖。"
        actions={
          <Button
            size="sm"
            variant="primary"
            disabled={!candidate || candidate.qaStatus !== 'pass' || !freezeNote}
            onClick={() => void ipStudioStore.approvePrototype()}
          >
            <Check className="h-3.5 w-3.5" /> 冻结 {draft.versionLabel === 'd1' ? 'v1' : 'vN'}
          </Button>
        }
      >
        <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-2">
          <input type="checkbox" checked={!!freezeNote} onChange={(event) => setFreezeNote(event.target.checked ? 'confirmed' : '')} className="mt-0.5" />
          我确认这张原型像本人、风格正确、发型/服装/配色满意；冻结后身份锁变化必须派生 vN+1。
        </label>
        {activeFrozen && (
          <div className="mt-2 rounded-lg bg-subtle/30 px-2.5 py-2 text-[11px] leading-relaxed text-ink-2">
            当前已冻结 {activeFrozen.versionLabel}，approved_anchor：{activeFrozen.approvedAnchor.file ?? '未设置'}。
            如需修改人物锁，请从当前 vN 派生 dN+1，不要直接覆盖。
          </div>
        )}
      </StageCard>

      <VersionHistory />
    </div>
  )
}

function VersionHistory() {
  const project = useIpStudioSelector((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  )
  const [changeNote, setChangeNote] = useState('')
  if (!project) return null
  const frozen = project.specs.filter((spec) => spec.kind === 'frozen')
  const drafts = project.specs.filter((spec) => spec.kind === 'draft')
  return (
    <StageCard
      title="版本历史"
      description="回退只切换当前 vN，不覆盖旧文件、旧提示词或旧验收记录。"
      actions={
        frozen.length > 0 ? (
          <div className="flex gap-1.5">
            <input
              value={changeNote}
              onChange={(event) => setChangeNote(event.target.value)}
              placeholder="变更说明"
              className="w-40 p-2 text-[11px]"
            />
            <Button size="sm" variant="default" onClick={() => void ipStudioStore.forkDraft(changeNote)}>
              <GitBranch className="h-3.5 w-3.5" /> 派生 dN+1
            </Button>
          </div>
        ) : undefined
      }
    >
      {drafts.length + frozen.length === 0 ? (
        <EmptyHint>还没有版本记录。</EmptyHint>
      ) : (
        <div className="space-y-1">
          {[...frozen, ...drafts].map((spec) => {
            const active = spec.id === project.activeSpecId
            const dirty = spec.kind === 'draft' && frozen.some((item) => specLocksChanged(spec, item))
            return (
              <div key={spec.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-subtle/30 px-2 py-1.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-mono text-ink">{spec.versionLabel}</span>
                  <Badge tone={spec.kind === 'frozen' ? 'success' : 'warn'}>{spec.kind}</Badge>
                  {active && <Badge tone="accent">当前</Badge>}
                  {dirty && <Badge tone="warn">人物锁有变化</Badge>}
                  <span className="text-ink-3">{spec.derivedFrom.changeNote || '无变更说明'}</span>
                </div>
                {spec.kind === 'frozen' && !active && (
                  <Button size="xs" variant="ghost" onClick={() => void ipStudioStore.rollbackToSpec(spec.id)}>
                    <RefreshCw className="h-3 w-3" /> 回退到此版本
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </StageCard>
  )
}
