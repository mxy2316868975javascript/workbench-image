/** 反推组图的 IP 选择器：选择已有 IP，或在弹窗内快速创建一个。 */
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, UserRound } from 'lucide-react'
import { useIpStudioSelector } from '../../store/ipStudioStore'
import { reverseStore, useReverseStoreSelector } from '../../store/reverseStore'
import { store } from '../../store/store'
import { getIpStyle } from '../../lib/ip-studio/styles'
import { AsyncImage } from '../viewer'
import { Badge, Button, Modal } from '../ui'
import { QuickIpCreate } from '../ip/QuickIpCreate'

export function IpPickerDialog() {
  const open = useReverseStoreSelector((state) => state.ipLibraryOpen)
  const error = useReverseStoreSelector((state) => state.ipError)
  const selectedId = useReverseStoreSelector((state) => state.project?.selectedIpId)
  const profiles = useIpStudioSelector((state) => state.groupProfiles)
  const quickRunning = useIpStudioSelector((state) => state.quick.running)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!open) setCreating(false)
  }, [open])

  const close = () => {
    if (creating && quickRunning) {
      store.requestConfirm({
        title: '生成还在进行',
        message: '关闭弹窗不会中断生成；完成后可以回到 IP 库查看。',
        confirmText: '关闭',
        run: () => {
          setCreating(false)
          reverseStore.closeIpLibrary()
        },
      })
      return
    }
    setCreating(false)
    reverseStore.closeIpLibrary()
  }

  const openWorkshop = () => {
    reverseStore.closeIpLibrary()
    store.setWorkspace('ip')
  }

  return (
    <Modal open={open} onClose={close} title="选择 IP 原型" width="max-w-3xl">
      <div className="max-h-[70vh] overflow-y-auto p-4">
        {creating ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                disabled={quickRunning}
                className={`flex items-center gap-1 text-[11px] ${
                  quickRunning ? 'cursor-not-allowed text-ink-3' : 'cursor-pointer text-accent hover:underline'
                }`}
              >
                <ArrowLeft className="h-3.5 w-3.5" /> 返回已有 IP
              </button>
              <span className="text-[10px] text-ink-3">创建完成后会自动设为当前 IP</span>
            </div>
            <div className="mt-3">
              <QuickIpCreate
                compact
                onDone={(projectId) => {
                  reverseStore.refreshIpProfiles()
                  reverseStore.selectIp(projectId)
                  setCreating(false)
                  reverseStore.closeIpLibrary()
                }}
              />
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-ink">已冻结 vN 的 IP 和内置模板</div>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                  组图会使用 approved_anchor 作为角色参考图；内置模板没有参考图，直接按模板锁生成。旧版 IP 只能提供原设定表，不能扩展资产。
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
                  快速创建一个 <ArrowRight className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="ghost" onClick={openWorkshop}>
                  完整创建
                </Button>
              </div>
            </div>

            {error && <div className="mt-2 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] text-danger">{error}</div>}

            {profiles.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-10 text-center">
                <UserRound className="mx-auto h-8 w-8 text-ink-3" />
                <div className="mt-2 text-[12px] font-medium text-ink">还没有可用的 IP 原型</div>
                <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-ink-3">
                  传一张照片、确认授权，点一次生成就能得到一个可用的 IP；
                  需要资产包和交付包时再走完整流程。
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
                    快速创建一个
                  </Button>
                  <Button size="sm" variant="ghost" onClick={openWorkshop}>
                    去 IP 库
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {profiles.map((profile) => {
                  const current = profile.id === selectedId
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => {
                        if (reverseStore.selectIp(profile.id)) reverseStore.closeIpLibrary()
                      }}
                      className={`flex gap-2 rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                        current ? 'border-accent bg-accent-soft/40' : 'border-line bg-panel hover:border-accent/50'
                      }`}
                    >
                      {profile.sheetBlob ? (
                        <AsyncImage blob={profile.sheetBlob} alt={profile.name} className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-line bg-subtle/40">
                          <UserRound className="h-6 w-6 text-ink-3" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="truncate text-[12px] font-medium text-ink">{profile.name}</span>
                          {profile.templateId && <Badge tone="accent">模板</Badge>}
                          {profile.legacy && <Badge tone="muted">旧版</Badge>}
                          {!profile.legacy && !profile.templateId && !profile.verified && <Badge tone="warn">未质检</Badge>}
                          {current && <Badge tone="success">当前</Badge>}
                        </div>
                        <div className="mt-0.5 text-[10px] text-ink-3">
                          {profile.templateId
                            ? '内置模板 · 锁定角色、服装与画风'
                            : profile.styleId === 'legacy'
                              ? '旧版设定'
                              : getIpStyle(profile.styleId).displayName}{' '}
                          · {profile.specVersion}
                        </div>
                        <div className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-ink-2">{profile.appearance || profile.brief}</div>
                        {!current && (
                          <div className="mt-1 flex items-center gap-1 text-[10px] text-accent">
                            <Check className="h-3 w-3" /> 设为当前 IP
                          </div>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
            <p className="mt-3 text-[10px] leading-relaxed text-ink-3">
              快速创建只生成可出图的冻结原型；资产包、QA 和交付包在「IP 库 → 完整 IP 包」里完成。
            </p>
          </>
        )}
      </div>
    </Modal>
  )
}
