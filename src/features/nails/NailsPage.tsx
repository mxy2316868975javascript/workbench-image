import { Plus, Sparkles, X } from 'lucide-react'
import { useEffect } from 'react'
import { Badge, Button, PageHeader, Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { NailMode } from '@/lib/nail/types'
import { NailExportPanel } from './components/NailExportPanel'
import { NailPlanGrid } from './components/NailPlanGrid'
import { NailProjectList } from './components/NailProjectList'
import { NailResultGrid } from './components/NailResultGrid'
import { NailSpecForm } from './components/NailSpecForm'
import { NailUploadPanel } from './components/NailUploadPanel'
import { useNailWorkflow } from './useNailWorkflow'

const MODES: Array<{ id: NailMode; label: string; description: string }> = [
  {
    id: 'listing',
    label: '穿戴甲上新图包',
    description: '白底/手模/场景/细节 + 尺寸卡/步骤卡 + 可选品牌卡；素材可选，不传按规格生成概念款',
  },
  {
    id: 'preview',
    label: '定制穿戴甲预览',
    description: '整手/特写预览 + 定制规格卡；手部照片和设计图可选，不传时生成通用手模',
  },
]

export function NailsPage() {
  const draft = useNailWorkflow((state) => state.draft)
  const booted = useNailWorkflow((state) => state.booted)
  const running = useNailWorkflow((state) => state.running)
  const error = useNailWorkflow((state) => state.error)
  const statusMessage = useNailWorkflow((state) => state.statusMessage)
  const boot = useNailWorkflow((state) => state.boot)
  const saveCurrent = useNailWorkflow((state) => state.saveCurrent)
  const newProject = useNailWorkflow((state) => state.newProject)
  const setMode = useNailWorkflow((state) => state.setMode)
  const clearError = useNailWorkflow((state) => state.clearError)

  useEffect(() => {
    void boot()
  }, [boot])

  useEffect(() => {
    const onPageHide = () => {
      void saveCurrent()
    }
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [saveCurrent])

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        icon={<Sparkles className="h-4 w-4" />}
        title="美甲工作台"
        badges={
          <Badge tone={draft.mode === 'listing' ? 'accent' : 'info'}>
            {draft.mode === 'listing' ? '上新图包' : '定制预览'}
          </Badge>
        }
        description="穿戴甲上新图包与定制预览；项目保存在本机 IndexedDB，不上传云端。"
        actions={
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            disabled={running}
            onClick={() => void newProject()}
          >
            新建项目
          </Button>
        }
      />

      {statusMessage || error ? (
        <div className="shrink-0 space-y-1 border-b border-line bg-panel/60 px-4 py-1.5">
          {statusMessage ? (
            <p className="flex items-center gap-1.5 text-[10px] text-ink-3">
              {running ? <Spinner className="h-3 w-3" /> : null}
              {statusMessage}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[10px] text-danger"
            >
              <span className="flex-1">{error}</span>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 shrink-0 px-1.5 text-[9px] text-danger hover:bg-danger/10"
                onClick={clearError}
              >
                <X className="h-3 w-3" />
                关闭
              </Button>
            </p>
          ) : null}
        </div>
      ) : null}

      <div data-app-scroll className="flex min-h-0 flex-1 overflow-hidden">
        <NailProjectList />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4">
          {!booted ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-ink-3">
              <Spinner className="h-4 w-4" />
              正在读取美甲项目…
            </div>
          ) : (
            <div className="mx-auto max-w-5xl space-y-4 pb-8">
              <div className="flex flex-wrap gap-2">
                {MODES.map((mode) => {
                  const active = draft.mode === mode.id
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={running}
                      className={cn(
                        'min-w-[220px] flex-1 cursor-pointer rounded-2xl border px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                        active
                          ? 'border-accent/50 bg-accent-soft/60 text-ink'
                          : 'border-line bg-panel/60 text-ink-2 hover:border-ink-3/40 hover:bg-hover',
                      )}
                      onClick={() => setMode(mode.id)}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        {mode.label}
                        {active ? <Badge tone="accent">当前</Badge> : null}
                      </span>
                      <span className="mt-1 block text-[11px] leading-4 text-ink-3">{mode.description}</span>
                    </button>
                  )
                })}
              </div>

              <NailUploadPanel />
              <NailSpecForm />
              <NailPlanGrid />
              <NailResultGrid />
              <NailExportPanel />
            </div>
          )}
        </main>
      </div>

      <footer className="shrink-0 border-t border-line bg-panel/80 px-4 py-1.5 text-[9px] text-ink-3">
        仅用于本人素材与商品图制作；商用前请确认上传素材版权、肖像授权和平台规则。
      </footer>
    </div>
  )
}
