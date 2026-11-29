/** 第 4 步：按风格能力创建资产请求，逐张生成、QA、定向重做。 */
import { Check, ImagePlus, Loader2, Plus, RotateCcw, Trash2, WandSparkles } from 'lucide-react'
import { useState } from 'react'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import { useStore } from '../../store/store'
import { IP_ASSET_FORM_HINTS, IP_ASSET_FORM_LABELS, assetPrefersAlpha, assetRequiresAlpha, isFullFigureForm } from '../../lib/ip-studio/asset-forms'
import { getFormSupport, getIpStyle } from '../../lib/ip-studio/styles'
import type { IpAsset, IpAssetForm, IpAssetRequest, IpMutableField } from '../../lib/ip-studio/types'
import { AsyncImage } from '../viewer'
import { Badge, Button, Field, ProgressBar, Select } from '../ui'
import { EmptyHint, QaChecklist, StageCard, StatusBadge } from './IpShared'

const FORM_ORDER: IpAssetForm[] = [
  'avatar',
  'bust_sticker',
  'full_body',
  'full_body_sticker',
  'outfit_variant',
  'scene_card',
  'cover_card',
]

export function IpAssetsStage() {
  const project = useIpStudioSelector((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  )
  const assets = useIpStudioSelector((state) => state.assets)
  const main = useStore()
  const [form, setForm] = useState<IpAssetForm>('avatar')
  const [variation, setVariation] = useState('')
  const [mutableField, setMutableField] = useState<IpMutableField>('expression')
  const [requiredProp, setRequiredProp] = useState('')
  const [background, setBackground] = useState('')
  const [lowerGarmentConfirmed, setLowerGarmentConfirmed] = useState(false)

  if (!project) return null
  const frozen = project.specs.find((spec) => spec.id === project.activeSpecId)
  if (!frozen) {
    return (
      <StageCard title="先冻结人物原型" description="资产扩展必须使用已确认的 character-spec-vN 与 approved_anchor。">
        <EmptyHint>当前没有已冻结的 vN。回到「原型」完成 QA 并冻结后再扩展资产。</EmptyHint>
      </StageCard>
    )
  }
  const styleId = project.brief.style.id
  if (styleId === 'legacy' || frozen.visualLock.styleId === 'legacy') {
    return (
      <StageCard title="旧版 IP 不能直接扩展" description="旧版只有一张设定表，没有授权、照片和 approved_anchor。">
        <EmptyHint>请先补齐为完整 IP：重新走风格、授权、照片和原型冻结流程。</EmptyHint>
      </StageCard>
    )
  }
  const availableForms = FORM_ORDER.filter((item) => getFormSupport(styleId, item) !== 'unsupported')
  const support = getFormSupport(styleId, form)

  const addRequest = async () => {
    const request: IpAssetRequest = {
      id: '',
      assetForm: form,
      variation: variation.trim() || 'neutral',
      targetBackground: background || (assetPrefersAlpha(form) ? 'transparent' : 'solid'),
      mutableField,
      requiredProp: requiredProp.trim() || undefined,
      lowerGarmentConfirmed,
    }
    await ipStudioStore.addAssetRequest(request)
    setVariation('')
    setRequiredProp('')
    setLowerGarmentConfirmed(false)
  }

  return (
    <div className="space-y-3">
      <StageCard
        title={`资产扩展 · ${frozen.versionLabel}`}
        description="只使用 approved_anchor 作为人物参考，不再用原始照片重新设计。每张资产独立生成、独立 QA。"
        actions={<Badge tone="success">锚点：{frozen.approvedAnchor.file ?? '未设置'}</Badge>}
      >
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="资产形态">
            <Select
              value={form}
              options={availableForms.map((item) => ({
                value: item,
                label: `${IP_ASSET_FORM_LABELS[item]}${getFormSupport(styleId, item) === 'conditional' ? '（条件）' : ''}`,
              }))}
              onChange={(value) => setForm(value as IpAssetForm)}
            />
          </Field>
          <Field label="本轮变量" hint="只改这一项">
            <Select
              value={mutableField}
              options={[
                { value: 'expression', label: '表情' },
                { value: 'pose', label: '姿势' },
                { value: 'gesture', label: '手势' },
                { value: 'required_prop', label: '必要道具' },
              ]}
              onChange={(value) => setMutableField(value as IpMutableField)}
            />
          </Field>
          <Field label="变化描述">
            <input
              value={variation}
              onChange={(event) => setVariation(event.target.value)}
              placeholder="例如：开心挥手"
              className="p-2 text-[12px]"
            />
          </Field>
          <Field label="背景">
            <input
              value={background}
              onChange={(event) => setBackground(event.target.value)}
              placeholder={assetRequiresAlpha(form) ? 'transparent' : 'solid'}
              className="p-2 text-[12px]"
            />
          </Field>
          <Field label="必要道具（可选）">
            <input
              value={requiredProp}
              onChange={(event) => setRequiredProp(event.target.value)}
              placeholder="例如：笔记本电脑"
              className="p-2 text-[12px]"
            />
          </Field>
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-ink-3">
          {IP_ASSET_FORM_HINTS[form]} 规格：{getIpStyle(styleId).defaults.aspectRatio}，{IP_ASSET_FORM_LABELS[form]}；
          {assetRequiresAlpha(form) ? '要求真实透明背景。' : '透明背景非必需。'}
        </p>
        {support === 'conditional' && (
          <div className="mt-1.5 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] text-warn">
            {IP_ASSET_FORM_LABELS[form]} 属于条件支持：请先确认该风格能保持角色一致性，再提交。
          </div>
        )}
        {isFullFigureForm(form) && (
          <label className="mt-1.5 flex items-start gap-2 text-[11px] text-ink-2">
            <input type="checkbox" checked={lowerGarmentConfirmed} onChange={(event) => setLowerGarmentConfirmed(event.target.checked)} className="mt-0.5" />
            下装、袜子和鞋子不明确时，按已确认角色卡和上衣做中性补全（本轮不再提问）。
          </label>
        )}
        <div className="mt-2 flex justify-end">
          <Button size="sm" variant="primary" onClick={() => void addRequest()}>
            <Plus className="h-3.5 w-3.5" /> 加入资产清单
          </Button>
        </div>
      </StageCard>

      <StageCard
        title="资产清单"
        description="每个表情、动作、换装或场景都生成一张独立 PNG；拼图只用于查看，不替代源资产。"
        actions={
          <Button
            size="sm"
            variant="default"
            disabled={!project.brief.scope.previewSheet}
            onClick={() => void ipStudioStore.buildPreviewSheet()}
          >
            <ImagePlus className="h-3.5 w-3.5" /> 生成预览拼图
          </Button>
        }
      >
        {project.brief.scope.requestedAssets.length === 0 ? (
          <EmptyHint>还没有资产请求。先在上方选择形态并加入清单。</EmptyHint>
        ) : (
          <div className="space-y-2">
            {project.brief.scope.requestedAssets.map((request) => (
              <AssetRequestCard
                key={request.id}
                request={request}
                assets={assets.filter((asset) => asset.requestId === request.id || asset.id === request.id)}
                styleId={styleId}
                task={request.taskId ? main.tasks[request.taskId] : undefined}
                taskImage={
                  request.taskId
                    ? (() => {
                        const task = main.tasks[request.taskId]
                        const imageId = task?.imageIds.find((id) => main.images[id]?.status === 'done') ?? task?.imageIds[0]
                        return imageId ? main.images[imageId] : undefined
                      })()
                    : undefined
                }
                onRemove={() => void ipStudioStore.removeAssetRequest(request.id)}
              />
            ))}
          </div>
        )}
      </StageCard>
    </div>
  )
}

function AssetRequestCard({
  request,
  assets,
  styleId,
  task,
  taskImage,
  onRemove,
}: {
  request: IpAssetRequest
  assets: IpAsset[]
  styleId: Parameters<typeof getFormSupport>[0]
  task?: { status: string; imageIds: string[] }
  taskImage?: { thumbBlob?: Blob }
  onRemove: () => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [failedItem, setFailedItem] = useState('')
  const [conditional, setConditional] = useState(false)
  const latest = assets[assets.length - 1]
  const selected = assets.find((asset) => asset.id === selectedId) ?? latest
  const support = getFormSupport(styleId, request.assetForm)
  const running = task?.status === 'running'
  const done = task?.status === 'completed' || task?.status === 'partial'
  const failed = task?.status === 'failed' || task?.status === 'cancelled'

  return (
    <div className="rounded-xl border border-line bg-subtle/20 p-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-medium text-ink">{request.variation || request.assetForm}</span>
            <Badge tone="muted">{IP_ASSET_FORM_LABELS[request.assetForm]}</Badge>
            {support === 'conditional' && <Badge tone="warn">条件支持</Badge>}
            <StatusBadge status={selected?.qaStatus ?? (failed ? 'failed' : done ? 'pending' : running ? 'running' : 'draft')} />
          </div>
          <div className="mt-0.5 text-[10px] text-ink-3">
            {request.mutableField}
            {request.requiredProp ? ` · ${request.requiredProp}` : ''} · 背景 {request.targetBackground || '默认'}
            {selected ? ` · 重做 ${selected.retryCount}/${2}` : ''}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button size="xs" variant="default" disabled={running || (!!request.taskId && !failed)} onClick={() => void ipStudioStore.submitAsset(request.id, conditional)}>
            {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <WandSparkles className="h-3 w-3" />}
            {failed ? '重试生成' : '生成'}
          </Button>
          <Button size="xs" variant="primary" disabled={!done || !!request.taskId} onClick={() => void ipStudioStore.adoptAssetCandidate(request.id)}>
            <Check className="h-3 w-3" /> 采用
          </Button>
          <Button size="xs" variant="ghost" onClick={onRemove}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {support === 'conditional' && (
        <label className="mt-1.5 flex items-start gap-2 text-[10px] text-warn">
          <input type="checkbox" checked={conditional} onChange={(event) => setConditional(event.target.checked)} className="mt-0.5" />
          已确认该风格能保持全身/该形态的角色一致性。
        </label>
      )}

      {running && (
        <div className="mt-1.5">
          <ProgressBar value={25} />
          <div className="mt-1 flex items-center gap-1 text-[10px] text-ink-3">
            <Loader2 className="h-3 w-3 animate-spin" /> 生成中…
          </div>
        </div>
      )}

      {(selected || taskImage?.thumbBlob) && (
        <div className="mt-2 grid gap-2 md:grid-cols-[180px_minmax(0,1fr)]">
          <div className="rounded-lg border border-line bg-panel p-1.5">
            <div className="flex min-h-32 items-center justify-center overflow-hidden rounded">
              {selected ? (
                <AsyncImage blob={selected.thumb} alt={request.variation} className="max-h-40 max-w-full object-contain" />
              ) : taskImage?.thumbBlob ? (
                <AsyncImage blob={taskImage.thumbBlob} alt="资产任务结果" className="max-h-40 max-w-full object-contain" />
              ) : null}
            </div>
            {selected && (
              <div className="mt-1 space-y-0.5 text-[9px] leading-relaxed text-ink-3">
                <div>{selected.pixelSize[0]}×{selected.pixelSize[1]} · {selected.alpha.actual ? 'alpha true' : 'alpha false'}</div>
                <div className="truncate">{selected.file}</div>
                <button type="button" className="text-accent" onClick={() => setSelectedId(selected.id)}>
                  查看 QA
                </button>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            {assets.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {assets.map((asset) => (
                  <Button
                    key={asset.id}
                    size="xs"
                    variant={selected?.id === asset.id ? 'subtle' : 'ghost'}
                    onClick={() => setSelectedId(asset.id)}
                  >
                    {asset.id} · {asset.qaStatus}
                  </Button>
                ))}
              </div>
            )}
            {selected ? (
              <QaChecklist qa={selected.qa} onChange={(qa) => void ipStudioStore.setAssetQa(selected.id, qa)} />
            ) : (
              <EmptyHint>生成并采用后在这里逐项 QA。</EmptyHint>
            )}
            {selected && selected.qaStatus !== 'pass' && (
              <div className="rounded-lg border border-line bg-panel p-2">
                <div className="text-[10px] font-medium text-ink-2">定向重做（最多 2 次）</div>
                <div className="mt-1 flex gap-1.5">
                  <input
                    value={failedItem}
                    onChange={(event) => setFailedItem(event.target.value)}
                    placeholder="只填失败项，例如：眼睛被裁掉"
                    className="min-w-0 flex-1 p-1.5 text-[11px]"
                  />
                  <Button
                    size="xs"
                    variant="default"
                    disabled={!failedItem.trim() || selected.retryCount >= 2}
                    onClick={() => void ipStudioStore.regenerateAsset(selected.id, failedItem)}
                  >
                    <RotateCcw className="h-3 w-3" /> 提交
                  </Button>
                  {selected.retryTaskId && (
                    <Button size="xs" variant="primary" onClick={() => void ipStudioStore.adoptRetry(selected.id)}>
                      采用重做
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
