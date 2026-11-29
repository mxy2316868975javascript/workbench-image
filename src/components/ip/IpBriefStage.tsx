/** 第 2 步：授权、照片预检和任务简报。 */
import { Check, ImagePlus, Loader2, ShieldCheck, Trash2, Upload, WandSparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ipStudioStore, useIpStudioSelector } from '../../store/ipStudioStore'
import { buildBriefContentGate } from '../../lib/ip-studio/contracts'
import type { IpInputBrief, IpPhotoRole } from '../../lib/ip-studio/types'
import { AsyncImage } from '../viewer'
import { Badge, Button, Field, Select } from '../ui'
import { GateList, StageCard } from './IpShared'

function splitList(value: string): string[] {
  return value
    .split(/[,，、\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function IpBriefStage() {
  const project = useIpStudioSelector((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  )
  const photos = useIpStudioSelector((state) => state.photos)
  const busy = useIpStudioSelector((state) => state.busy)
  const [brief, setBrief] = useState<IpInputBrief | null>(project?.brief ?? null)
  const [precheckTraits, setPrecheckTraits] = useState<Parameters<typeof ipStudioStore.applyVisibleTraits>[0] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setBrief(project?.brief ?? null)
  }, [project?.id, project?.brief])

  useEffect(
    () => () => {
      // 切换项目时丢弃未落库的旧简报，避免写进新项目
      if (saveTimer.current) clearTimeout(saveTimer.current)
    },
    [project?.id],
  )

  if (!project || !brief) return null
  const errors = buildBriefContentGate({ ...brief, status: 'ready' }, photos)
  const ready = project.brief.status === 'ready'
  const consent = brief.rights.likenessConsent === 'confirmed'

  // 文本输入本地即时更新，400ms 后再落库，避免每个按键都重写整个项目。
  const save = (next: IpInputBrief) => {
    setBrief(next)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      void ipStudioStore.saveBrief(next)
    }, 400)
  }

  const markReady = async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const next = { ...brief, status: 'ready' as const }
    const gate = buildBriefContentGate(next, photos)
    if (gate.length > 0) {
      await ipStudioStore.saveBrief({ ...next, status: 'draft' })
      return
    }
    setBrief(next)
    await ipStudioStore.saveBrief(next)
  }

  return (
    <div className="space-y-3">
      <StageCard
        title="肖像授权与素材权利"
        description="在接收照片或传入生成工具前先确认授权。原始照片只用于当前创作参考，不会进入交付包。"
        actions={<Badge tone={brief.rights.likenessConsent === 'confirmed' ? 'success' : 'warn'}>
          {brief.rights.likenessConsent === 'confirmed' ? '授权已确认' : '待确认授权'}
        </Badge>}
      >
        <div className="space-y-2">
          <div className="rounded-lg bg-warn-soft/60 px-3 py-2 text-[11px] leading-relaxed text-warn">
            请确认你有权使用这些照片来制作个人 IP；若照片包含他人或未成年人，请已取得适当授权。请勿上传证件、住址、联系方式等敏感信息。
          </div>
          <label className="flex items-start gap-2 text-[12px] text-ink-2">
            <input
              type="checkbox"
              checked={brief.rights.likenessConsent === 'confirmed'}
              onChange={(event) =>
                void save({
                  ...brief,
                  rights: {
                    ...brief.rights,
                    likenessConsent: event.target.checked ? 'confirmed' : 'pending',
                  },
                })
              }
              className="mt-0.5"
            />
            我已确认有权使用这些照片制作个人 IP
          </label>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="主体身份">
              <Select
                value={brief.rights.subjectAuthority}
                options={[
                  { value: 'self', label: '本人' },
                  { value: 'authorized_third_party', label: '已获授权的他人' },
                  { value: 'minor_guardian', label: '未成年人（监护人）' },
                ]}
                onChange={(value) =>
                  void save({
                    ...brief,
                    rights: {
                      ...brief.rights,
                      subjectAuthority: value as typeof brief.rights.subjectAuthority,
                      thirdPartyOrMinorConsent: value === 'self' ? 'not_applicable' : 'pending',
                    },
                  })
                }
              />
            </Field>
            <Field label="他人/未成年人授权">
              <Select
                value={brief.rights.thirdPartyOrMinorConsent}
                options={[
                  { value: 'not_applicable', label: '不适用' },
                  { value: 'pending', label: '待确认' },
                  { value: 'confirmed', label: '已确认' },
                ]}
                onChange={(value) =>
                  void save({
                    ...brief,
                    rights: { ...brief.rights, thirdPartyOrMinorConsent: value as never },
                  })
                }
              />
            </Field>
            <Field label="用途">
              <Select
                value={brief.rights.intendedUse}
                options={[
                  { value: 'personal', label: '个人使用' },
                  { value: 'commercial', label: '商业用途' },
                  { value: 'client_work', label: '客户项目' },
                  { value: 'other', label: '其他' },
                ]}
                onChange={(value) =>
                  void save({ ...brief, rights: { ...brief.rights, intendedUse: value as never } })
                }
              />
            </Field>
          </div>
        </div>
      </StageCard>

      <StageCard
        title="身份照片（1–2 张）"
        description="至少一张清楚正脸或三分之四角度主图；辅助图只用来校正一项特征。AI 预检只提取可见特征，不推断年龄、种族、健康、宗教等敏感属性。预检是可选的：视觉端点不可用或预检失败时，直接点照片上的「标记可用」继续，不会阻塞。"
        actions={
          <>
            <Button size="sm" variant="default" disabled={!!busy || !consent} onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> 上传照片
            </Button>
            <Button
              size="sm"
              variant="subtle"
              disabled={!!busy || !consent || photos.length === 0}
              onClick={async () => {
                const result = await ipStudioStore.runPhotoPrecheck()
                if (result) setPrecheckTraits(result.visibleTraits)
              }}
            >
              {busy === 'precheck' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WandSparkles className="h-3.5 w-3.5" />}
              AI 预检
            </Button>
          </>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            if (files.length > 0) void ipStudioStore.addPhotos(files)
            event.target.value = ''
          }}
        />
        {!consent && (
          <div className="mb-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
            先在上方确认肖像授权，再上传照片或调用 AI 预检。
          </div>
        )}
        {photos.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-3 py-8 text-center">
            <ImagePlus className="h-6 w-6 text-ink-3" />
            <div className="text-[11px] text-ink-3">还没有照片。上传一张主图开始。</div>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {photos.map((photo) => (
              <div key={photo.id} className="rounded-xl border border-line bg-subtle/20 p-2">
                <div className="flex gap-2">
                  <AsyncImage blob={photo.thumb} alt={photo.sourceRef || '身份照片'} className="h-24 w-24 shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <Badge tone={photo.role === 'primary_identity' ? 'accent' : 'muted'}>
                        {photo.role === 'primary_identity' ? '主身份图' : '辅助图'}
                      </Badge>
                      <Button size="xs" variant="ghost" onClick={() => void ipStudioStore.removePhoto(photo.id)}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                    <Select
                      size="sm"
                      value={photo.role}
                      options={[
                        { value: 'primary_identity', label: '主身份图' },
                        { value: 'optional_feature_check', label: '辅助图' },
                      ]}
                      onChange={(value) => void ipStudioStore.updatePhoto(photo.id, { role: value as IpPhotoRole })}
                    />
                    <div className="flex items-center gap-1">
                      <Badge tone={photo.usable === 'usable' ? 'success' : photo.usable === 'unusable' ? 'danger' : 'warn'}>
                        {photo.usable === 'usable' ? '可用' : photo.usable === 'unusable' ? '不可用' : '待预检'}
                      </Badge>
                      <Button size="xs" variant="ghost" onClick={() => void ipStudioStore.updatePhoto(photo.id, { usable: 'usable' })}>
                        <Check className="h-3 w-3" /> 标记可用
                      </Button>
                    </div>
                  </div>
                </div>
                <textarea
                  value={photo.notes}
                  onChange={(event) => void ipStudioStore.updatePhoto(photo.id, { notes: event.target.value })}
                  placeholder={photo.role === 'optional_feature_check' ? '辅助图只校正哪项特征？例如：刘海分缝' : '预检备注'}
                  className="mt-1.5 min-h-12 w-full resize-y p-2 text-[11px] leading-relaxed"
                />
              </div>
            ))}
          </div>
        )}
        {precheckTraits && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-success-soft px-2.5 py-2 text-[11px] text-success">
            <span>预检完成，可以把照片中的可见特征填入人物锁。</span>
            <Button
              size="xs"
              variant="default"
              onClick={() => {
                void ipStudioStore.applyVisibleTraits(precheckTraits)
                setPrecheckTraits(null)
              }}
            >
              填入人物锁
            </Button>
          </div>
        )}
      </StageCard>

      <StageCard title="任务简报" description="只追问照片无法判断的信息。用户明确给出的内容优先；无法判断的项目留空，不自行补设。">
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="模式">
            <Select
              value={brief.creative.mode}
              options={[
                { value: 'reusable_ip', label: '可复用 IP 套图' },
                { value: 'quick_avatar', label: '快速头像' },
              ]}
              onChange={(value) =>
                void save({ ...brief, creative: { ...brief.creative, mode: value as never } })
              }
            />
          </Field>
          <Field label="账号定位 / 内容主题">
            <input
              value={brief.creative.positioning}
              onChange={(event) => void save({ ...brief, creative: { ...brief.creative, positioning: event.target.value } })}
              placeholder="例如：小红书职场穿搭"
              className="p-2 text-[12px]"
            />
          </Field>
          <Field label="气质 / 语气">
            <input
              value={brief.creative.tone}
              onChange={(event) => void save({ ...brief, creative: { ...brief.creative, tone: event.target.value } })}
              placeholder="例如：亲切、专业、容易在小尺寸下辨认"
              className="p-2 text-[12px]"
            />
          </Field>
          <Field label="主色 / 辅助色" hint="逗号分隔">
            <input
              value={brief.creative.palette.join('、')}
              onChange={(event) =>
                void save({ ...brief, creative: { ...brief.creative, palette: splitList(event.target.value) } })
              }
              placeholder="例如：焦糖橙、墨绿、米白"
              className="p-2 text-[12px]"
            />
          </Field>
          <Field label="必须保留" hint="逗号分隔">
            <input
              value={brief.creative.preserve.join('、')}
              onChange={(event) =>
                void save({ ...brief, creative: { ...brief.creative, preserve: splitList(event.target.value) } })
              }
              placeholder="例如：眼镜、左耳缺一角"
              className="p-2 text-[12px]"
            />
          </Field>
          <Field label="明确不要" hint="逗号分隔">
            <input
              value={brief.creative.avoid.join('、')}
              onChange={(event) =>
                void save({ ...brief, creative: { ...brief.creative, avoid: splitList(event.target.value) } })
              }
              placeholder="例如：写实皮肤、复杂背景"
              className="p-2 text-[12px]"
            />
          </Field>
        </div>
        <label className="mt-2 flex items-center gap-2 text-[11px] text-ink-2">
          <input
            type="checkbox"
            checked={brief.scope.previewSheet}
            onChange={(event) => void ipStudioStore.setPreviewSheet(event.target.checked)}
          />
          需要生成预览拼图（只在所有源资产 QA 通过后生成）
        </label>
      </StageCard>

      <StageCard
        title="简报门禁"
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => void save(brief)}>
              保存草稿
            </Button>
            <Button size="sm" variant="primary" disabled={ready || errors.length > 0} onClick={() => void markReady()}>
              <ShieldCheck className="h-3.5 w-3.5" /> 完成简报
            </Button>
          </>
        }
      >
        {ready ? (
          <div className="flex items-center gap-1.5 rounded-lg bg-success-soft px-2.5 py-2 text-[11px] text-success">
            <Check className="h-3.5 w-3.5" /> 简报已就绪，可以进入原型阶段。
          </div>
        ) : (
          <GateList errors={errors} />
        )}
        <p className="mt-2 text-[10px] leading-relaxed text-ink-3">
          照片在本机压缩为 WebP 后存入 IndexedDB；只有生成原型或资产时才会作为参考图发送到你配置的生图端点。
          {photos.length > 0 && ` 当前 ${photos.length} 张，${photos.filter((photo) => photo.usable === 'usable').length} 张可用。`}
        </p>
      </StageCard>
    </div>
  )
}
