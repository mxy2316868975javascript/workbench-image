import { motion } from 'motion/react'
import { StructuredResult } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { CharacterInspector } from '../components/CharacterInspector'
import { ContentInspector } from '../components/ContentInspector'
import { SaveInspector } from '../components/SaveInspector'
import { SourceInspector } from '../components/SourceInspector'
import { StoryboardInspector } from '../components/StoryboardInspector'
import { VisionInspector } from '../components/VisionInspector'
import { useLabFlowStore } from '../useLabFlowStore'
import { LAB_NODE_DEFINITIONS } from './definitions'
import { InspectorTimeline } from './InspectorTimeline'
import { LAB_STATUS_META } from './status'

function NodePanel({ onRequestReset }: { onRequestReset: () => void }) {
  const selected = useLabFlowStore((state) => state.flow.selected)

  switch (selected) {
    case 'source':
      return <SourceInspector />
    case 'vision':
      return <VisionInspector />
    case 'content':
      return <ContentInspector />
    case 'character':
      return <CharacterInspector />
    case 'storyboard':
      return <StoryboardInspector />
    case 'save':
    case 'done':
      return <SaveInspector onRequestReset={onRequestReset} />
  }
}

export function NodeInspector({ onRequestReset }: { onRequestReset: () => void }) {
  const selected = useLabFlowStore((state) => state.flow.selected)
  const node = useLabFlowStore((state) => state.flow.nodes[state.flow.selected])
  const definition = LAB_NODE_DEFINITIONS[selected]
  const meta = LAB_STATUS_META[node.status]
  const failedSubsteps = node.substeps.filter((substep) => substep.status === 'error')
  const completedSubsteps = node.substeps.filter(
    (substep) => substep.status === 'success' || substep.status === 'skipped',
  ).length

  return (
    <div>
      <div className="z-10 lg:sticky lg:top-0">
        <WorkflowInspectorHeader
          index={definition.index}
          title={definition.title}
          icon={definition.icon}
          status={node.status}
          statusLabel={meta.label}
          hint={definition.hint}
          meta={node.status === 'running' ? <Elapsed startedAt={node.startedAt} /> : null}
        />
      </div>

      <motion.div
        key={selected}
        className="space-y-5 p-4"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
      >
        {node.error || failedSubsteps.length > 0 ? (
          <WorkflowInspectorSection title="错误详情">
            <div className="space-y-2 rounded-xl border border-danger/30 bg-danger-soft/45 px-3 py-2.5">
              {node.error ? (
                <p className="whitespace-pre-wrap break-words text-[11px] leading-5 text-danger">{node.error}</p>
              ) : null}
              {failedSubsteps.length > 0 ? (
                <StructuredResult
                  tone="danger"
                  value={failedSubsteps.map((substep) => ({
                    子步骤: substep.label,
                    详情: substep.detail ?? '未返回详情',
                    ...(substep.done !== null && substep.total !== null
                      ? { 进度: `${substep.done}/${substep.total}` }
                      : {}),
                  }))}
                />
              ) : null}
            </div>
          </WorkflowInspectorSection>
        ) : null}

        <WorkflowInspectorSection
          title="子步骤"
          meta={node.substeps.length > 0 ? `${completedSubsteps}/${node.substeps.length}` : undefined}
        >
          <InspectorTimeline node={node} />
        </WorkflowInspectorSection>

        <section className="border-t border-line pt-4" aria-label={`${definition.title}编辑区`}>
          <NodePanel onRequestReset={onRequestReset} />
        </section>
      </motion.div>
    </div>
  )
}
