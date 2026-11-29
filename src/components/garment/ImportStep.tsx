/** 第 1 步：上传多视角商品图并发起视觉拆解 */
import { useRef, useState } from 'react'
import { ImagePlus, Loader2, ScanSearch, Settings2, Trash2 } from 'lucide-react'
import { garmentStore, useGarmentStore, useGarmentStoreSelector } from '../../store/garmentStore'
import { useStore } from '../../store/store'
import { AsyncImage } from '../viewer'
import { Badge, Button, Select } from '../ui'
import {
  GARMENT_CATEGORY_LABELS,
  GARMENT_SOURCE_VIEW_LABELS,
  MAX_GARMENT_SOURCES,
} from '../../lib/garment/spec'
import type { GarmentSourceView } from '../../lib/garment/types'
import type { RefReject } from '../../lib/refs'

const VIEW_OPTIONS = (Object.keys(GARMENT_SOURCE_VIEW_LABELS) as GarmentSourceView[]).map((value) => ({
  value,
  label: GARMENT_SOURCE_VIEW_LABELS[value],
}))

export function ImportStep() {
  const project = useGarmentStoreSelector((state) =>
    state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
  )
  const { analyzing, settings, error } = useGarmentStore()
  const { demo } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [rejects, setRejects] = useState<RefReject[]>([])
  const [dragging, setDragging] = useState(false)

  const addFiles = async (files: FileList | File[]) => {
    const result = await garmentStore.addFiles(files)
    setRejects(result.rejected)
  }

  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-ink-3">
        <ScanSearch className="h-10 w-10 opacity-40" />
        <div className="text-sm">还没有服装拆解项目</div>
        <Button variant="primary" onClick={() => garmentStore.createProject()}>
          <ImagePlus className="h-4 w-4" /> 新建拆解项目
        </Button>
        {demo && <p className="text-[11px]">演示模式不写数据库，配置端点后可在本地使用完整流程。</p>}
      </div>
    )
  }

  const ready = project.analysisStatus === 'ready'
  const sources = project.sources

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-4">
      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">上传商品图</span>
              <Badge tone="muted">
                {sources.length}/{MAX_GARMENT_SOURCES} 张
              </Badge>
              {project.spec && <Badge tone="accent">{GARMENT_CATEGORY_LABELS[project.spec.category]}</Badge>}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              建议正面 + 背面 + 细节。多图能减少背面和内里的猜测。图片只存本浏览器。
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="max-w-[240px] truncate text-[11px] text-ink-3" title={`${settings.baseUrl} · ${settings.model}`}>
              {settings.model ? `${settings.model}` : '未配置拆解模型'}
            </span>
            <Button variant="ghost" size="sm" onClick={() => garmentStore.openSettings()}>
              <Settings2 className="h-3.5 w-3.5" /> 端点
            </Button>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => fileRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') fileRef.current?.click()
          }}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void addFiles(event.dataTransfer.files)
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files)
            if (files.length > 0) void addFiles(files)
          }}
          className={`mt-3 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-6 transition-colors ${
            dragging ? 'border-accent bg-accent-soft' : 'border-line bg-subtle/30 hover:border-accent'
          }`}
        >
          <ImagePlus className="h-5 w-5 text-ink-3" />
          <span className="text-xs text-ink-2">点击选择、拖拽或直接粘贴图片</span>
          <span className="text-[10px] text-ink-3">PNG / JPEG / WebP，单张最大 20MB</span>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files) void addFiles(event.target.files)
            event.target.value = ''
          }}
        />

        {rejects.length > 0 && (
          <div className="mt-2 rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
            {rejects.map((item) => `${item.name}：${item.reason}`).join('；')}
          </div>
        )}

        {sources.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {sources.map((source, index) => (
              <div key={source.id} className="group relative overflow-hidden rounded-lg border border-line bg-subtle/30">
                <AsyncImage blob={source.thumb} alt={source.name} className="h-32 w-full object-cover" />
                <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                  #{index + 1}
                </span>
                <button
                  type="button"
                  title="删除图片"
                  onClick={() => garmentStore.removeSource(source.id)}
                  className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded bg-black/60 text-white opacity-0 transition-opacity hover:bg-danger group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
                <div className="p-1.5">
                  <Select
                    size="sm"
                    value={source.view}
                    options={VIEW_OPTIONS}
                    onChange={(value) => garmentStore.setSourceView(source.id, value as GarmentSourceView)}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <Button
            variant="primary"
            disabled={sources.length === 0 || analyzing || demo}
            onClick={() => void garmentStore.analyze()}
          >
            {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}
            {analyzing ? '拆解中…' : ready ? '重新拆解' : '开始拆解'}
          </Button>
          {analyzing && (
            <Button variant="ghost" onClick={() => garmentStore.cancelAnalysis()}>
              取消
            </Button>
          )}
          {ready && (
            <Button variant="default" onClick={() => garmentStore.setStep(2)}>
              查看拆解卡
            </Button>
          )}
          <span className="text-[11px] text-ink-3">
            {analyzing ? '模型正在逐张看图，通常 1–3 分钟' : '拆解会覆盖现有 spec 与部件表'}
          </span>
        </div>
      </section>

      {error && (
        <div className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] leading-relaxed text-danger">{error}</div>
      )}

      {project.analysisStatus === 'failed' && project.analysisError && !error && (
        <div className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] leading-relaxed text-danger">
          {project.analysisError}
        </div>
      )}

      {project.analysisWarning && (
        <div className="rounded-lg bg-warn-soft px-3 py-2 text-[12px] leading-relaxed text-warn">
          {project.analysisWarning}
        </div>
      )}

      {ready && project.spec && (
        <section className="rounded-xl border border-line bg-panel p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">拆解完成</Badge>
            <span className="text-xs text-ink-2">
              {GARMENT_CATEGORY_LABELS[project.spec.category]} · {project.parts.length} 个部件
            </span>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-2">{project.spec.summary || '（没有摘要）'}</p>
          {project.spec.unknowns.length > 0 && (
            <p className="mt-1 text-[11px] leading-relaxed text-warn">
              待确认：{project.spec.unknowns.join('；')}
            </p>
          )}
          {project.spec.brandMarks.length > 0 && (
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              检测到品牌标识（{project.spec.brandMarks.join('；')}），出图会主动排除。
            </p>
          )}
        </section>
      )}
    </div>
  )
}
