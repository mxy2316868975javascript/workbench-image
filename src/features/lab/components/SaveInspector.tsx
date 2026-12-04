import { ArrowRight, FolderCheck, RotateCcw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button } from '@/components/ui'
import { useLabFlowStore } from '../useLabFlowStore'

export function SaveInspector({ onRequestReset }: { onRequestReset: () => void }) {
  const state = useLabFlowStore()
  const navigate = useNavigate()
  const project = state.project
  const storyboard = state.storyboard

  if (!project) {
    return (
      <p className="rounded-xl border border-dashed border-line p-4 text-center text-[11px] leading-5 text-ink-3">
        分镜生成成功后会自动创建项目，并把角色参考图写入本机。
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-success/35 bg-success-soft/40 p-3">
        <div className="flex items-center gap-2">
          <FolderCheck className="h-4 w-4 text-success" />
          <p className="text-sm font-semibold text-ink">《{project.name}》</p>
          <Badge tone="success">已存本机</Badge>
        </div>
        <p className="mt-1 text-[11px] leading-4 text-ink-2">
          {storyboard ? `${storyboard.pages} 页 · ${storyboard.panels} 格` : '草稿已创建'}
          {state.savedReferences > 0 ? ` · ${state.savedReferences} 张参考图` : ''}
          {state.referenceFailures > 0 ? ` · ${state.referenceFailures} 张参考图失败` : ''}
        </p>
        <p className="mt-1 font-mono text-[10px] text-ink-3">{project.id}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => navigate('/image')} leftIcon={<ArrowRight className="h-3.5 w-3.5" />}>
          打开生图工作台
        </Button>
        <Button variant="ghost" onClick={onRequestReset} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
          重新开始
        </Button>
      </div>

      <p className="text-[10px] leading-4 text-ink-3">
        项目创建后再修改上游内容，需要重新生成；重新生成会创建新项目，旧项目不会被覆盖。
      </p>
    </div>
  )
}
