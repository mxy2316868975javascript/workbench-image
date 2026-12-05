/** 本机存档概览：持久化状态、配额占用、项目图片统计和备份入口。 */
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Badge, Button } from '@/components/ui'
import { exportProject } from '@/lib/backup/project'
import { listComicImages } from '@/lib/db/comicImages'
import {
  formatBytes,
  type PersistenceStatus,
  readPersistenceStatus,
  readStorageEstimate,
  requestPersistentStorage,
  type StorageEstimate,
} from '@/lib/db/storage'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'

interface ArchiveStats {
  total: number
  selected: number
  candidate: number
  reference: number
  bytes: number
}

const STATUS_META: Record<PersistenceStatus, { label: string; tone: 'success' | 'warn' | 'muted' }> = {
  granted: { label: '已开启持久化', tone: 'success' },
  denied: { label: '未持久化', tone: 'warn' },
  unsupported: { label: '浏览器不支持', tone: 'muted' },
}

export function StoragePanel({
  projectId,
  refreshToken,
}: {
  projectId: string | null
  refreshToken?: string | number
}) {
  const pushToast = useAppStore((state) => state.pushToast)
  const [status, setStatus] = useState<PersistenceStatus | null>(null)
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null)
  const [stats, setStats] = useState<ArchiveStats | null>(null)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)

  const load = useCallback(async () => {
    const [nextStatus, nextEstimate] = await Promise.all([readPersistenceStatus(), readStorageEstimate()])
    setStatus(nextStatus)
    setEstimate(nextEstimate)
    if (!projectId) {
      setStats(null)
      return
    }
    try {
      const images = await listComicImages(projectId)
      setStats({
        total: images.length,
        selected: images.filter((image) => image.kind === 'selected').length,
        candidate: images.filter((image) => image.kind === 'candidate').length,
        reference: images.filter((image) => image.kind === 'reference').length,
        bytes: images.reduce((sum, image) => sum + image.blob.size, 0),
      })
    } catch (error) {
      pushToast('error', `读取本机存档失败：${messageOf(error)}`)
    }
  }, [projectId, pushToast])

  // biome-ignore lint/correctness/useExhaustiveDependencies: 项目或生成进度变化时重新统计本机存档。
  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const enablePersistence = async () => {
    if (busy) return
    setBusy(true)
    try {
      const next = await requestPersistentStorage()
      setStatus(next)
      if (next === 'granted') pushToast('success', '已开启持久化存储，浏览器不会轻易清理本机存档')
      else if (next === 'denied') pushToast('error', '浏览器未授权持久化，空间紧张时可能清理本机数据')
      else pushToast('error', '当前浏览器不支持持久化存储，请定期导出项目备份')
    } finally {
      setBusy(false)
      void load()
    }
  }

  const handleExport = async () => {
    if (!projectId || exporting) return
    setExporting(true)
    try {
      await exportProject(projectId)
      pushToast('success', '项目备份已导出（草稿、已选图和参考图）')
    } catch (error) {
      pushToast('error', `导出失败：${messageOf(error)}`)
    } finally {
      setExporting(false)
    }
  }

  const meta = status ? STATUS_META[status] : null
  const usageRatio = estimate && estimate.quota > 0 ? estimate.usage / estimate.quota : 0

  return (
    <div className="rounded-xl border border-line bg-bg/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-ink-3" />
          <span className="text-xs font-semibold text-ink">本机存档</span>
          {meta ? <Badge tone={meta.tone}>{meta.label}</Badge> : null}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="min-h-11"
          loading={busy}
          onClick={() => void enablePersistence()}
          disabled={status === 'granted' || status === 'unsupported'}
        >
          开启持久化
        </Button>
      </div>

      <p className="mt-2 text-[11px] leading-5 text-ink-2">
        {estimate
          ? `浏览器已用 ${formatBytes(estimate.usage)} / 配额 ${formatBytes(estimate.quota)}`
          : '当前浏览器不提供配额信息'}
        {usageRatio >= 0.8 ? <span className="text-danger"> · 空间接近上限，建议清理或备份</span> : null}
      </p>

      <p className="text-[11px] leading-5 text-ink-2">
        {stats
          ? `本项目 ${stats.total} 张图（已选 ${stats.selected} · 候选 ${stats.candidate} · 参考 ${stats.reference}），共 ${formatBytes(stats.bytes)}`
          : projectId
            ? '读取本项目图片…'
            : '选择项目后统计图片'}
      </p>

      {status === 'denied' ? (
        <p className="text-[11px] leading-5 text-warn">
          未获得持久化授权：清空站点数据或浏览器空间紧张时，本机存档可能被清理。
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          variant="ghost"
          className="min-h-11"
          onClick={() => void load()}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          刷新统计
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="min-h-11"
          loading={exporting}
          disabled={!projectId || exporting}
          onClick={() => void handleExport()}
        >
          导出项目备份
        </Button>
      </div>
    </div>
  )
}
