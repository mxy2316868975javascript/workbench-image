import { Check, PlugZap, X } from 'lucide-react'
import { Button } from '@/components/ui'
import type { ConnectionState } from '../useSettingsStore'

interface ConnectionTestProps {
  state: ConnectionState
  onTest: () => void
  onPickModel: (model: string) => void
}

export function ConnectionTest({ state, onTest, onPickModel }: ConnectionTestProps) {
  return (
    <section className="rounded-xl border border-line bg-subtle/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-medium text-ink">连接测试</h3>
          <p className="mt-0.5 text-[11px] text-ink-3">请求 GET /models，只验证端点和密钥，不生成图片。</p>
        </div>
        <Button
          size="sm"
          onClick={onTest}
          loading={state.status === 'testing'}
          leftIcon={<PlugZap className="h-3.5 w-3.5" />}
        >
          测试连接
        </Button>
      </div>

      {state.status === 'success' ? (
        <div className="mt-3 space-y-2">
          <p className="flex items-center gap-1.5 text-[11px] text-success">
            <Check className="h-3.5 w-3.5" />
            连接成功，返回 {state.models.length} 个模型
          </p>
          {state.models.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {state.models.slice(0, 24).map((model) => (
                <button
                  key={model}
                  type="button"
                  onClick={() => onPickModel(model)}
                  className="cursor-pointer rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-ink-2 transition-colors hover:border-accent hover:text-accent"
                >
                  {model}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-ink-3">端点没有返回模型列表，可以手动填写模型名。</p>
          )}
        </div>
      ) : null}

      {state.status === 'error' ? (
        <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-danger">
          <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {state.message}
        </p>
      ) : null}
    </section>
  )
}
