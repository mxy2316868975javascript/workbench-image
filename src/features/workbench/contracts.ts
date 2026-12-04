/** 工作台组件之间的 props 契约；实现可以扩展，但不能破坏这些字段。 */

import type {
  ContentPage,
  ContentPost,
  IPProfile,
  QARecord,
  Template,
  WorkflowDefinition,
  WorkflowRun,
} from '@/lib/content/types'

export type WorkbenchTab = 'script' | 'page' | 'spec' | 'text' | 'qa'

export interface CanvasPreviewProps {
  post: ContentPost
  page: ContentPage
  template: Template
  ipProfile: IPProfile | null
  imageUrls: Record<string, string>
  fontFamily: string
  onError?: (message: string) => void
}

export interface QAChecklistProps {
  qa: QARecord
  onChange: (qa: QARecord) => void
  onRunAuto: () => void
  disabled?: boolean
}

export interface ExportDialogProps {
  open: boolean
  post: ContentPost
  qa: QARecord | null
  template: Template
  imageUrls: Record<string, string>
  onClose: () => void
  onExported?: (packageId: string) => void
}

export interface RunTimelineProps {
  definition: WorkflowDefinition
  run: WorkflowRun
  selectedNodeId: string | null
  onSelectNode: (nodeId: string) => void
  onRetry: (nodeId: string) => void
  disabled?: boolean
}

export interface NewPostDialogProps {
  open: boolean
  onClose: () => void
  onCreate: (input: { ipCharacterId: string | null; title: string }) => Promise<void>
}
