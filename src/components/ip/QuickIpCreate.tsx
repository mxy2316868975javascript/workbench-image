/**
 * 快速创建 IP：一个表单 + 一次点击，自动完成建项目、授权、照片、
 * 原型生成、采用和冻结。失败可只重跑生成阶段。
 */
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Circle, ImagePlus, Loader2, ShieldCheck, Sparkles } from 'lucide-react'
import { store, useStoreSelector } from '../../store/store'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import {
  QUICK_IP_STEPS,
  QUICK_IP_STEP_LABELS,
} from '../../lib/ip-studio/quick'
import { IP_STYLES, getIpStyle } from '../../lib/ip-studio/styles'
import type { IpAssetQa, IpStyleId } from '../../lib/ip-studio/types'
import { AsyncImage } from '../viewer'
import { Badge, Button, Field, Select } from '../ui'
import { QaChecklist } from './IpShared'

interface QuickIpCreateProps {
  /** 弹窗内使用的紧凑布局 */
  compact?: boolean
  /** 工坊模式：完成后去做一篇图文 */
  onOpenXhsPost?: () => void
  /** 切到完整模式补充资产与交付 */
  onOpenFull?: () => void
  /** 弹窗模式：创建成功后由调用方接管（选中并关闭） */
  onDone?: (projectId: string) => void
}

export function QuickIpCreate({ compact = false, onOpenXhsPost, onOpenFull, onDone }: QuickIpCreateProps) {
  const quick = useIpStudioSelector((state) => state.quick)
  const storeError = useIpStudioSelector((state) => state.error)
  const projects = useIpStudioSelector((state) => state.projects)
  const assets = useIpStudioSelector((state) => state.assets)
  const groupProfiles = useIpStudioSelector((state) => state.groupProfiles)
  const activeProjectId = useIpStudioSelector((state) => state.activeProjectId)
  const model = useStoreSelector((state) => state.settings.model)
  const demo = useStoreSelector((state) => state.demo)

  const [name, setName] = useState('我的 IP')
  const [styleId, setStyleId] = useState<IpStyleId>('IP-04')
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [consent, setConsent] = useState(false)
  const startedRef = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // 每次打开表单清掉上一轮结果；正在运行时不打断
  useEffect(() => {
    ipStudioStore.resetQuickState()
  }, [])

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  useEffect(() => {
    if (!startedRef.current) return
    if (quick.done && quick.projectId) {
      startedRef.current = false
      onDone?.(quick.projectId)
    }
  }, [quick.done, quick.projectId, onDone])

  const projectId = quick.projectId ?? activeProjectId
  const project = projectId ? projects.find((item) => item.id === projectId) : undefined
  const profile = projectId ? groupProfiles.find((item) => item.id === projectId) : undefined
  const spec = project?.specs.find((item) => item.id === project.activeSpecId && item.kind === 'frozen')
  const anchorId = spec?.approvedAnchor.assetId
  const anchor = anchorId ? assets.find((item) => item.id === anchorId) : undefined

  const running = quick.running
  const currentIndex = quick.step ? QUICK_IP_STEPS.indexOf(quick.step) : -1
  const canStart = !!photo && consent && !!name.trim() && !!model && !demo && !running
  const errorText = quick.error ?? storeError

  const pickPhoto = (file: File | undefined) => {
    if (!file) return
    setPhoto(file)
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current)
      return URL.createObjectURL(file)
    })
  }

  const start = async () => {
    if (!canStart || !photo) return
    startedRef.current = true
    await ipStudioStore.quickCreateIp({
      name: name.trim() || '我的 IP',
      styleId,
      photo,
      consent,
    })
  }

  const retry = async () => {
    startedRef.current = true
    if (quick.projectId && quick.setupComplete) {
      await ipStudioStore.quickGenerate(quick.projectId)
      return
    }
    if (photo) {
      await ipStudioStore.quickCreateIp({ name: name.trim() || '我的 IP', styleId, photo, consent })
    }
  }

  const updateQa = (qa: IpAssetQa) => {
    if (anchor) void ipStudioStore.setAssetQa(anchor.id, qa)
  }

  return (
    <div className={compact ? 'flex flex-col gap-3' : 'mx-auto flex w-full max-w-3xl flex-col gap-3 p-4'}>
      {!running && !quick.done && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-ink">快速创建一个可用 IP</div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                填名称、选风格、传一张清晰照片并确认授权。点一次生成，会自动完成原型候选、采用和冻结，
                不生成资产包与交付包。
              </p>
            </div>
            <Badge tone="accent">约 1 分钟</Badge>
          </div>

          {demo && (
            <div className="mt-3 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] text-warn">
              演示模式不支持真实生成。
            </div>
          )}
          {!model.trim() && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] text-warn">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" /> 还没有配置主生图模型。
              </span>
              <Button size="xs" onClick={() => store.openSettings()}>
                去生图设置
              </Button>
            </div>
          )}

          <div className="mt-3 flex flex-col gap-3">
            <Field label="IP 名称">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={running}
                placeholder="例如：小满"
                className="p-2.5 text-[12px]"
              />
            </Field>

            <Field label="风格" hint={`${getIpStyle(styleId).displayName} · 之后可在完整模式派生新版本`}>
              <Select
                value={styleId}
                options={IP_STYLES.map((style) => ({ value: style.id, label: style.displayName }))}
                onChange={(value) => setStyleId(value as IpStyleId)}
                size="sm"
              />
            </Field>

            <Field label="身份照片" hint="1 张清晰正脸或半身照；PNG / JPEG / WebP，最大 20MB">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    pickPhoto(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
                <Button size="sm" disabled={running} onClick={() => fileRef.current?.click()}>
                  <ImagePlus className="h-3.5 w-3.5" /> {photo ? '更换照片' : '选择照片'}
                </Button>
                {photo && <span className="truncate text-[11px] text-ink-3">{photo.name}</span>}
                {preview && (
                  <img
                    src={preview}
                    alt="身份照片预览"
                    className="h-14 w-14 rounded-lg border border-line object-cover"
                  />
                )}
              </div>
            </Field>

            <label className="flex items-start gap-2 rounded-lg bg-warn-soft/50 px-2.5 py-2 text-[11px] leading-relaxed text-ink-2">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                disabled={running}
                className="mt-0.5"
              />
              <span>
                我已确认有权使用这张照片制作个人 IP；照片不包含他人或未成年人，也不含证件、住址等敏感信息。
              </span>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-ink-3">会调用 1 次生图模型；不跑 AI 预检，也不做资产扩展。</span>
            <Button variant="primary" size="sm" disabled={!canStart} onClick={() => void start()}>
              <Sparkles className="h-3.5 w-3.5" /> 生成可用 IP
            </Button>
          </div>

          {errorText && !running && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
              <span className="min-w-0">{errorText}</span>
              {quick.projectId && quick.setupComplete ? (
                <Button size="xs" onClick={() => void retry()} disabled={running}>
                  重试生成
                </Button>
              ) : photo ? (
                <Button size="xs" onClick={() => void retry()} disabled={running}>
                  重试
                </Button>
              ) : null}
            </div>
          )}
        </div>
      )}

      {running && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-ink">正在创建「{name.trim() || '我的 IP'}」</div>
            <Button size="xs" variant="ghost" onClick={() => ipStudioStore.cancelQuickCreate()}>
              取消
            </Button>
          </div>
          <ul className="mt-3 flex flex-col">
            {QUICK_IP_STEPS.map((step, index) => {
              const done = currentIndex > index
              const active = currentIndex === index
              return (
                <li key={step} className="flex items-center gap-2 border-b border-line/60 py-1.5 last:border-b-0">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {active ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                    ) : done ? (
                      <Check className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <Circle className="h-2 w-2 text-ink-3 opacity-60" />
                    )}
                  </span>
                  <span className={`text-[11px] ${active || done ? 'text-ink-2' : 'text-ink-3'}`}>
                    {QUICK_IP_STEP_LABELS[step]}
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-3">
            原型生成通常需要 30 到 60 秒；切到其他页面不会中断。
          </p>
        </div>
      )}

      {quick.done && !running && profile && (
        <div className="rounded-xl border border-accent/40 bg-accent-soft/40 p-4">
          <div className="flex flex-wrap items-start gap-3">
            <AsyncImage
              blob={profile.sheetBlob}
              alt={profile.name}
              className="h-24 w-24 shrink-0 rounded-xl border border-line object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-ink">{profile.name}</span>
                <Badge tone="success">{profile.specVersion}</Badge>
                <Badge tone={profile.verified ? 'success' : 'warn'}>
                  {profile.verified ? '已质检' : '未质检'}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-2">
                已可用于反推和正文配图；没有选择原创 IP 的项目也可以继续用小黑。
                快速模式没有逐项核对 QA，需要时可以在这里补。
              </p>
            </div>
          </div>

          {!profile.verified && anchor && (
            <details className="mt-3 rounded-lg border border-line bg-panel/60 px-2.5 py-2">
              <summary className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-ink-2">
                <ShieldCheck className="h-3.5 w-3.5" /> 补质检（可选）
              </summary>
              <div className="mt-2">
                <QaChecklist qa={anchor.qa} onChange={updateQa} />
              </div>
            </details>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {onOpenXhsPost && (
              <Button variant="primary" size="sm" onClick={onOpenXhsPost}>
                去做一篇图文
              </Button>
            )}
            {onOpenFull && (
              <Button size="sm" onClick={onOpenFull}>
                补充资产与交付
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => ipStudioStore.resetQuickState()}>
              再建一个
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
