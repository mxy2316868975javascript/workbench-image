import { motion } from 'motion/react'
import { Badge } from '@/components/ui'
import { CharacterInspector } from '../components/CharacterInspector'
import { ContentInspector } from '../components/ContentInspector'
import { SaveInspector } from '../components/SaveInspector'
import { SourceInspector } from '../components/SourceInspector'
import { StoryboardInspector } from '../components/StoryboardInspector'
import { VisionInspector } from '../components/VisionInspector'
import { useLabFlowStore } from '../useLabFlowStore'
import { LAB_NODE_DEFINITIONS } from './definitions'
import { Elapsed } from './Elapsed'
import { InspectorTimeline } from './InspectorTimeline'
import { StatusDot } from './StatusDot'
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
  const Icon = definition.icon

  return (
    <div>
      <div className="z-10 border-b border-line bg-panel px-4 py-3 lg:sticky lg:top-0">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle text-ink-3">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] text-ink-3">{String(definition.index).padStart(2, '0')}</span>
              <h2 className="text-sm font-semibold text-ink">{definition.title}</h2>
              <Badge tone={meta.tone}>
                <StatusDot status={node.status} className="mr-1" />
                <motion.span
                  key={meta.label}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.12 }}
                >
                  {meta.label}
                </motion.span>
              </Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-ink-3">{definition.hint}</p>
          </div>
          {node.status === 'running' ? (
            <Elapsed
              startedAt={node.startedAt}
              className="mt-1 shrink-0 font-mono tabular-nums text-[10px] text-accent"
            />
          ) : null}
        </div>
      </div>

      <motion.div
        key={selected}
        className="space-y-4 p-4"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
      >
        <section aria-labelledby="inspector-timeline-title">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 id="inspector-timeline-title" className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">
              子步骤
            </h3>
            {node.error ? <span className="text-[10px] text-danger">执行失败</span> : null}
          </div>
          <InspectorTimeline node={node} />
        </section>

        <section className="border-t border-line pt-3" aria-label={`${definition.title}编辑区`}>
          <NodePanel onRequestReset={onRequestReset} />
        </section>
      </motion.div>
    </div>
  )
}
