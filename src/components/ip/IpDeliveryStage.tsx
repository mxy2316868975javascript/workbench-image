/** 第 5 步：manifest、发布校验、验收与导出。 */
import { CheckCircle2, Download, FileArchive, Loader2, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import { buildAcceptanceRecord, buildManifest } from '../../lib/ip-studio/contracts'
import { downloadBlobAs } from '../../lib/image-utils'
import type { IpValidationResult } from '../../lib/ip-studio/types'
import { Badge, Button, Field } from '../ui'
import { EmptyHint, StageCard, StatusBadge } from './IpShared'

export function IpDeliveryStage() {
  const project = useIpStudioSelector((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  )
  const assets = useIpStudioSelector((state) => state.assets)
  const photos = useIpStudioSelector((state) => state.photos)
  const [validation, setValidation] = useState<IpValidationResult | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  if (!project) return null
  const spec = project.specs.find((item) => item.id === project.activeSpecId)
  const release = project.releases.find((item) => item.id === project.currentReleaseId) ?? project.releases[project.releases.length - 1]
  if (!spec || !release) {
    return (
      <StageCard title="还没有可交付的发布" description="先冻结 vN，并至少采用一张通过 QA 的资产。">
        <EmptyHint>完成原型冻结和资产 QA 后，这里会生成 manifest 和验收记录。</EmptyHint>
      </StageCard>
    )
  }
  const manifest = buildManifest({ project, spec, release, assets })
  const acceptance = buildAcceptanceRecord({ project, spec, release, photos, assets })
  const sourceAssets = manifest.assets.filter((asset) => asset.role === 'source_asset')
  const preview = manifest.assets.find((asset) => asset.role === 'preview')

  const runValidation = async () => {
    setBusy('validate')
    const result = await ipStudioStore.markReleaseQaPassed(release.id)
    setValidation(result)
    setBusy(null)
  }

  const exportZip = async (privateBackup: boolean) => {
    setBusy(privateBackup ? 'backup' : 'export')
    const result = await ipStudioStore.exportRelease(release.id, privateBackup)
    setBusy(null)
    if (!result) return
    downloadBlobAs(result.blob, result.filename)
  }

  return (
    <div className="space-y-3">
      <StageCard
        title={`交付发布 · ${release.release}`}
        description="manifest 记录真实文件的尺寸、透明通道、SHA-256 和 QA 状态；预览拼图不能替代 source_asset。"
        actions={
          <>
            <StatusBadge status={release.status} />
            <Badge tone="muted">{spec.versionLabel}</Badge>
            <Badge tone="muted">{sourceAssets.length} 个源资产</Badge>
            {preview && <Badge tone="success">有预览</Badge>}
          </>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="default" disabled={!!busy} onClick={() => void runValidation()}>
            {busy === 'validate' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            汇总 QA 并发布校验
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!!busy || release.status === 'accepted'}
            onClick={() => void ipStudioStore.acceptRelease(release.id)}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> 接受发布
          </Button>
          <Button size="sm" variant="default" disabled={!!busy} onClick={() => void exportZip(false)}>
            {busy === 'export' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            导出交付包
          </Button>
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void exportZip(true)}>
            {busy === 'backup' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileArchive className="h-3.5 w-3.5" />}
            完整备份（含照片，勿分享）
          </Button>
        </div>
        {validation && (
          <div className="mt-2 space-y-1.5">
            {validation.errors.length === 0 ? (
              <div className="rounded-lg bg-success-soft px-2.5 py-2 text-[11px] text-success">
                发布校验通过：文件、尺寸、alpha、哈希和 QA 状态一致。
              </div>
            ) : (
              <div className="rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
                <div className="font-medium">发布校验未通过</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {validation.errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </div>
            )}
            {validation.warnings.length > 0 && (
              <div className="rounded-lg bg-warn-soft px-2.5 py-2 text-[10px] leading-relaxed text-warn">
                {validation.warnings.join('；')}
              </div>
            )}
          </div>
        )}
      </StageCard>

      <StageCard title="交付清单 · manifest" description={`contracts/delivery-manifest-${release.release}.json`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-[10px] text-ink-2">
            <thead>
              <tr className="border-b border-line text-left text-ink-3">
                <th className="py-1.5 pr-2">Asset</th>
                <th className="py-1.5 pr-2">Role</th>
                <th className="py-1.5 pr-2">文件</th>
                <th className="py-1.5 pr-2">尺寸</th>
                <th className="py-1.5 pr-2">Alpha</th>
                <th className="py-1.5 pr-2">QA</th>
                <th className="py-1.5 pr-2">SHA-256</th>
              </tr>
            </thead>
            <tbody>
              {manifest.assets.map((asset) => (
                <tr key={asset.id} className="border-b border-line/60">
                  <td className="py-1.5 pr-2 font-mono">{asset.id}</td>
                  <td className="py-1.5 pr-2">{asset.role}</td>
                  <td className="max-w-[220px] truncate py-1.5 pr-2" title={asset.file}>{asset.file}</td>
                  <td className="py-1.5 pr-2">{asset.pixel_size[0]}×{asset.pixel_size[1]}</td>
                  <td className="py-1.5 pr-2">
                    {asset.alpha.required ? (asset.alpha.actual ? 'required/true' : 'required/false') : asset.alpha.actual ? 'actual true' : 'n/a'}
                  </td>
                  <td className="py-1.5 pr-2">{asset.qa_status}</td>
                  <td className="max-w-[120px] truncate py-1.5 pr-2 font-mono" title={asset.sha256}>{asset.sha256 || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {manifest.assets.length === 0 && <EmptyHint>当前发布还没有资产。</EmptyHint>}
        <p className="mt-1.5 text-[10px] leading-relaxed text-ink-3">
          预览拼图只登记为 preview；要求真实 alpha 的资产若实际为 false，只能留在 rework。
        </p>
      </StageCard>

      <StageCard title="验收记录" description={`contracts/acceptance-qa-${release.release}.md`}>
        <div className="grid gap-2 sm:grid-cols-4">
          <GateCell label="肖像授权" status={acceptance.gates.consent} />
          <GateCell label="身份图预检" status={acceptance.gates.photos} />
          <GateCell label="风格素材/文字规范" status={acceptance.gates.styleRights} />
          <GateCell label="已确认角色版本" status={acceptance.gates.spec} />
        </div>
        <div className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_220px]">
          <div className="space-y-1">
            {acceptance.assetResults.map((item) => (
              <div key={item.assetId} className="flex items-center justify-between rounded-lg bg-subtle/30 px-2 py-1.5 text-[11px]">
                <span className="font-mono text-ink-2">{item.assetId}</span>
                <StatusBadge status={item.result} />
              </div>
            ))}
            {acceptance.assetResults.length === 0 && <EmptyHint>还没有资产验收记录。</EmptyHint>}
          </div>
          <div>
            <Field label="用户反馈">
              <textarea
                value={acceptance.feedback}
                onChange={(event) =>
                  void ipStudioStore.updateReleaseAcceptance(release.id, { feedback: event.target.value })
                }
                className="min-h-20 w-full resize-y p-2 text-[11px] leading-relaxed"
                placeholder="哪些项要返修？哪些已确认？"
              />
            </Field>
            <div className="mt-1.5 text-[10px] text-ink-3">
              AI 发布状态：{acceptance.aiStatus}（机器字段 + 人工 QA 汇总） · 用户验收：{acceptance.userStatus}
            </div>
          </div>
        </div>
      </StageCard>

      <ReleaseHistory />
    </div>
  )
}

function GateCell({ label, status }: { label: string; status: string }) {
  return (
    <div className="rounded-lg bg-subtle/30 px-2.5 py-2">
      <div className="text-[10px] text-ink-3">{label}</div>
      <div className="mt-1">
        <StatusBadge status={status} />
      </div>
    </div>
  )
}

function ReleaseHistory() {
  const project = useIpStudioSelector((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  )
  if (!project) return null
  return (
    <StageCard title="发布历史" description="rN 只切换当前发布，不覆盖旧文件、旧提示词或旧验收记录。">
      {project.releases.length === 0 ? (
        <EmptyHint>还没有发布记录。</EmptyHint>
      ) : (
        <div className="space-y-1">
          {project.releases.map((release) => (
            <div key={release.id} className="flex items-center justify-between rounded-lg bg-subtle/30 px-2 py-1.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-ink">{release.release}</span>
                <Badge tone="muted">{release.specVersion}</Badge>
                <StatusBadge status={release.status} />
                <span className="text-ink-3">{release.assetIds.length} 个资产</span>
              </div>
              {release.id !== project.currentReleaseId && (
                <Button size="xs" variant="ghost" onClick={() => void ipStudioStore.rollbackToRelease(release.id)}>
                  切换到该发布
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </StageCard>
  )
}
