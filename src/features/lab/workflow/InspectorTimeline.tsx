import { Elapsed } from '@/components/workflow/Elapsed'
import { SubstepTimeline, type SubstepTimelineItem } from '@/components/workflow/SubstepTimeline'
import { formatDuration, type LabNodeState } from './model'

/** 把 lab 的子步骤状态映射到共享时间线，轴和标记样式由共享组件统一处理。 */
export function InspectorTimeline({ node }: { node: LabNodeState }) {
  const items: SubstepTimelineItem[] = node.substeps.map((substep) => {
    const duration =
      substep.status !== 'running' && substep.startedAt !== null && substep.finishedAt !== null
        ? formatDuration(substep.finishedAt - substep.startedAt)
        : null

    return {
      id: substep.id,
      label: substep.label,
      status: substep.status,
      done: substep.done,
      total: substep.total,
      detail: substep.detail,
      trailing: substep.status === 'running' ? <Elapsed startedAt={substep.startedAt} /> : duration,
    }
  })

  return <SubstepTimeline items={items} />
}
