/**
 * 图文内容工作台的共享类型。
 * 只放纯类型和跨模块契约，不依赖 React、IndexedDB 或具体端点。
 */

export type Visibility = 'private' | 'workspace' | 'public'

export type AssetType = 'background' | 'prop' | 'expression' | 'pose' | 'font' | 'reference'

export type AssetLicense = 'owned' | 'licensed' | 'generated' | 'unknown'

export type PostStatus =
  | 'draft'
  | 'script_ready'
  | 'planned'
  | 'spec_ready'
  | 'rendered'
  | 'qa_pending'
  | 'approved'
  | 'exported'
  | 'blocked'

export type PageRole = 'cover' | 'inner' | 'ending'

export type TextRole = 'title' | 'body' | 'emphasis' | 'caption' | 'tag'

export type PanelRole = 'hook' | 'body' | 'turn' | 'ending'

export type PanelImageStatus = 'empty' | 'generating' | 'ready' | 'error'

export interface CommercialFields {
  workspaceId: string
  createdBy: string
  updatedBy: string
  visibility: Visibility
}

export interface ContentScript {
  topic: string
  hook: string
  body: string
  turn: string
  ending: string
  cta: string
}

export interface ContentPagePlan {
  pageId: string
  title: string
  goal: string
  panelTasks: [string, string]
}

export interface PanelSpec {
  id: string
  index: 0 | 1
  role: PanelRole
  scene: string
  characterIds: string[]
  action: string
  expression: string
  props: string[]
  background: string
  composition: string
  textZone: string
  negativePrompt: string
  size: string
  promptOverride: string
  seed: number | null
  status: PanelImageStatus
  selectedImageId: string | null
  candidateImageIds: string[]
  error: string | null
}

export interface TextBlock {
  id: string
  role: TextRole
  panelId: string | null
  content: string
  x: number
  y: number
  width: number
  height: number
  align: 'left' | 'center' | 'right'
  fontToken: string
  colorToken: string
  fontSize: number
  lineHeight: number
  maxLines: number
}

export interface ContentPage {
  id: string
  role: PageRole
  order: number
  templateId: string
  panels: PanelSpec[]
  textBlocks: TextBlock[]
  imageIds: string[]
  composedImageId: string | null
  qaStatus: 'pending' | 'passed' | 'failed'
}

export interface ContentPost extends CommercialFields {
  id: string
  title: string
  ipCharacterId: string | null
  status: PostStatus
  script: ContentScript
  pagePlan: ContentPagePlan[]
  pages: ContentPage[]
  caption: string
  tags: string[]
  coverPageId: string
  version: number
  createdAt: number
  updatedAt: number
}

export interface TemplatePanelSlot {
  id: string
  index: number
  x: number
  y: number
  width: number
  height: number
  titleZone: TextZone
}

export interface TextZone {
  id: string
  role: TextRole
  x: number
  y: number
  width: number
  height: number
  align: 'left' | 'center' | 'right'
  fontSize: number
  lineHeight: number
  maxLines: number
}

export interface TemplateTokens {
  titleFont: string
  bodyFont: string
  titleColor: string
  bodyColor: string
  accentColor: string
  paperColor: string
  panelBorderColor: string
}

export interface Template extends CommercialFields {
  id: string
  name: string
  pageRole: PageRole
  canvas: { width: number; height: number }
  panels: TemplatePanelSlot[]
  textZones: TextZone[]
  tokens: TemplateTokens
  version: number
  status: 'draft' | 'approved' | 'archived'
  license: AssetLicense
  createdAt: number
  updatedAt: number
}

export interface AssetRef extends CommercialFields {
  id: string
  type: AssetType
  name: string
  tags: string[]
  license: AssetLicense
  source: string
  fileId: string
  createdAt: number
  updatedAt: number
}

export interface IPProfile extends CommercialFields {
  id: string
  name: string
  characterId: string
  threeViewIds: string[]
  expressions: AssetRef[]
  poses: AssetRef[]
  outfits: AssetRef[]
  palette: string[]
  forbidden: string[]
  version: number
  createdAt: number
  updatedAt: number
}

export type QASeverity = 'high' | 'medium' | 'low'

export type QACheckStatus = 'pending' | 'passed' | 'failed' | 'na'

export type QACategory = 'content' | 'visual' | 'layout' | 'license' | 'platform' | 'duplicate'

export interface QACheck {
  id: string
  label: string
  category: QACategory
  mode: 'auto' | 'manual'
  severity: QASeverity
  status: QACheckStatus
  detail: string | null
}

export interface QARecord {
  id: string
  postId: string
  pageId: string | null
  checks: QACheck[]
  status: 'pending' | 'passed' | 'failed'
  notes: string
  createdAt: number
  checkedAt: number | null
}

export type WorkflowNodeType =
  | 'start'
  | 'end'
  | 'llm'
  | 'image'
  | 'human'
  | 'tool'
  | 'condition'
  | 'iteration'
  | 'code'

export type WorkflowNodeStatus = 'idle' | 'running' | 'waiting_human' | 'success' | 'warning' | 'error' | 'skipped'

export interface WorkflowNode {
  id: string
  type: WorkflowNodeType
  title: string
  description: string
  config: Record<string, unknown>
  position: { x: number; y: number }
}

export interface WorkflowEdge {
  id: string
  source: string
  target: string
  sourceHandle: string | null
  targetHandle: string | null
}

export interface WorkflowDefinition extends CommercialFields {
  id: string
  name: string
  version: number
  schemaVersion: number
  status: 'draft' | 'approved' | 'archived'
  license: AssetLicense
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  inputs: string[]
  outputs: string[]
  createdAt: number
  updatedAt: number
}

export interface WorkflowNodeState {
  status: WorkflowNodeStatus
  startedAt: number | null
  finishedAt: number | null
  error: string | null
  summary: string
  output: unknown
}

export interface WorkflowRun {
  id: string
  postId: string
  workflowId: string
  workflowVersion: number
  status: 'idle' | 'running' | 'waiting_human' | 'success' | 'error' | 'canceled'
  nodeStates: Record<string, WorkflowNodeState>
  currentNodeId: string | null
  startedAt: number | null
  finishedAt: number | null
  error: string | null
  createdAt: number
  updatedAt: number
}

export type WorkflowEventType =
  | 'run/start'
  | 'run/done'
  | 'run/error'
  | 'node/start'
  | 'node/progress'
  | 'node/waiting_human'
  | 'node/success'
  | 'node/warning'
  | 'node/error'
  | 'node/skipped'

export interface WorkflowEvent {
  type: WorkflowEventType
  nodeId?: string
  status?: WorkflowNodeStatus
  message?: string
  summary?: string
  output?: unknown
  progress?: { done: number; total: number }
  at: number
}

export interface NodeResult {
  status: 'success' | 'warning' | 'waiting_human' | 'error' | 'skipped'
  summary?: string
  output?: unknown
  error?: string
}

export interface WorkflowContext {
  post: ContentPost
  run: WorkflowRun
  definition: WorkflowDefinition
  signal: AbortSignal
  emit: (event: WorkflowEvent) => void
  savePost: (post: ContentPost) => Promise<void>
  saveRun: (run: WorkflowRun) => Promise<void>
}

export interface NodeExecutor {
  type: WorkflowNodeType
  run: (node: WorkflowNode, context: WorkflowContext) => Promise<NodeResult>
}

export interface ExportManifestImage {
  id: string
  path: string
  pageId: string
  panelId: string | null
  width: number
  height: number
  license: AssetLicense
}

export interface ExportManifest {
  format: 'workbench-content-post'
  version: 1
  exportedAt: number
  post: {
    id: string
    title: string
    version: number
    status: PostStatus
  }
  pages: Array<{
    id: string
    role: PageRole
    order: number
    templateId: string
    templateVersion: number
    imageId: string
  }>
  ip: {
    characterId: string | null
    profileId: string | null
  }
  images: ExportManifestImage[]
  assets: Array<{ id: string; type: AssetType; license: AssetLicense; source: string }>
  qa: {
    status: QARecord['status']
    failed: number
    passed: number
  }
}

export interface ExportPackage {
  id: string
  postId: string
  imageIds: string[]
  title: string
  caption: string
  tags: string[]
  manifest: ExportManifest
  createdAt: number
}
