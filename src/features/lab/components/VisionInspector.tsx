import { Image as ImageIcon, TriangleAlert } from 'lucide-react'
import { useLabFlowStore } from '../useLabFlowStore'
import { ImageCard } from './ImageCard'

export function VisionInspector() {
  const state = useLabFlowStore()
  const images = state.content?.images ?? state.vision?.images ?? []

  if (state.manualSource) {
    return (
      <div className="rounded-xl border border-line bg-subtle/50 p-3 text-[11px] leading-5 text-ink-2">
        当前内容来自手动文案，没有调用视觉模型。需要逐图解析时，在上方「来源」节点重新粘贴链接解析。
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {state.warnings.length > 0 ? (
        <div className="rounded-xl border border-warn/35 bg-warn-soft p-3 text-[11px] leading-5 text-warn">
          <p className="flex items-center gap-1.5 font-medium">
            <TriangleAlert className="h-3.5 w-3.5" />
            解析提示
          </p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {state.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {images.length > 0 ? (
        <div className="space-y-2">
          {images.map((image) => (
            <ImageCard key={image.id} image={image} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line p-6 text-center">
          <ImageIcon className="h-5 w-5 text-ink-3" />
          <p className="text-[11px] text-ink-3">解析后会在这里显示每张图的文字、角色和画面描述。</p>
        </div>
      )}
    </div>
  )
}
