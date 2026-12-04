/** 图文仓储：读取全部收窄，保存统一刷新 updatedAt，删除级联图片、运行、导出包和 QA。 */
import {
  DEFAULT_PANEL_SIZE,
  DEFAULT_TEMPLATE_ID,
  DEFAULT_USER_ID,
  DEFAULT_WORKSPACE_ID,
  MAX_CAPTION_LENGTH,
  MAX_CONTENT_PAGES,
  MAX_PANEL_CANDIDATES,
  MAX_PANELS_PER_PAGE,
  MAX_TAGS,
  MAX_TITLE_LENGTH,
} from '../content/constants.ts'
import type {
  ContentPage,
  ContentPagePlan,
  ContentPost,
  ContentScript,
  PageRole,
  PanelImageStatus,
  PanelRole,
  PanelSpec,
  PostStatus,
  TextBlock,
  TextRole,
  Visibility,
} from '../content/types'
import { sanitizeContentImageRecord } from './contentImages.ts'
import { getDB } from './core.ts'
import type { ContentImageRecord, ContentPostRecord, WorkflowRunRecord } from './types'
import { sanitizeWorkflowRun } from './workflowRepo.ts'

const POST_STATUSES: readonly PostStatus[] = [
  'draft',
  'script_ready',
  'planned',
  'spec_ready',
  'rendered',
  'qa_pending',
  'approved',
  'exported',
  'blocked',
]

const PAGE_ROLES: readonly PageRole[] = ['cover', 'inner', 'ending']
const TEXT_ROLES: readonly TextRole[] = ['title', 'body', 'emphasis', 'caption', 'tag']
const PANEL_ROLES: readonly PanelRole[] = ['hook', 'body', 'turn', 'ending']
const PANEL_STATUSES: readonly PanelImageStatus[] = ['empty', 'generating', 'ready', 'error']
const QA_STATUSES = ['pending', 'passed', 'failed'] as const
const ALIGNS = ['left', 'center', 'right'] as const
const VISIBILITIES: readonly Visibility[] = ['private', 'workspace', 'public']

const MAX_ID_LENGTH = 120
const MAX_TEXT_BLOCKS = 50
const MAX_IMAGE_REFS = 20

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function text(raw: unknown): string {
  return typeof raw === 'string' ? raw : ''
}

function trimmed(raw: unknown, max = MAX_ID_LENGTH): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : ''
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

function finiteNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
}

function positiveNumber(raw: unknown, fallback: number): number {
  const value = finiteNumber(raw, fallback)
  return value > 0 ? value : fallback
}

function timestamp(raw: unknown, fallback: number): number {
  const value = finiteNumber(raw, fallback)
  return value >= 0 ? value : fallback
}

function nullableId(raw: unknown): string | null {
  const value = trimmed(raw)
  return value || null
}

function uniqueStrings(raw: unknown, cap: number): string[] {
  if (!Array.isArray(raw)) return []
  const values: string[] = []
  for (const item of raw) {
    const value = trimmed(item)
    if (!value || values.includes(value)) continue
    values.push(value)
    if (values.length >= cap) break
  }
  return values
}

export function sanitizeContentPost(raw: unknown): ContentPost | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  if (!id) return null
  const now = Date.now()
  const createdAt = timestamp(record.createdAt, now)

  const pages: ContentPage[] = []
  if (Array.isArray(record.pages)) {
    for (const [index, item] of record.pages.slice(0, MAX_CONTENT_PAGES).entries()) {
      const page = sanitizePage(item, index)
      if (page) pages.push(page)
    }
  }

  const coverCandidate = nullableId(record.coverPageId)
  const coverPageId =
    coverCandidate && pages.some((page) => page.id === coverCandidate) ? coverCandidate : (pages[0]?.id ?? '')

  const scriptRecord = asRecord(record.script)
  const script: ContentScript = {
    topic: text(scriptRecord?.topic),
    hook: text(scriptRecord?.hook),
    body: text(scriptRecord?.body),
    turn: text(scriptRecord?.turn),
    ending: text(scriptRecord?.ending),
    cta: text(scriptRecord?.cta),
  }

  return {
    id,
    workspaceId: trimmed(record.workspaceId) || DEFAULT_WORKSPACE_ID,
    createdBy: trimmed(record.createdBy) || DEFAULT_USER_ID,
    updatedBy: trimmed(record.updatedBy) || DEFAULT_USER_ID,
    visibility: oneOf(record.visibility, VISIBILITIES, 'private'),
    title: trimmed(record.title, MAX_TITLE_LENGTH) || '未命名图文',
    ipCharacterId: nullableId(record.ipCharacterId),
    status: oneOf(record.status, POST_STATUSES, 'draft'),
    script,
    pagePlan: sanitizePagePlan(record.pagePlan),
    pages,
    caption: trimmed(record.caption, MAX_CAPTION_LENGTH),
    tags: uniqueStrings(record.tags, MAX_TAGS),
    coverPageId,
    version: Math.max(1, Math.trunc(positiveNumber(record.version, 1))),
    createdAt,
    updatedAt: Math.max(createdAt, timestamp(record.updatedAt, createdAt)),
  }
}

function sanitizePagePlan(raw: unknown): ContentPagePlan[] {
  if (!Array.isArray(raw)) return []
  const plan: ContentPagePlan[] = []
  for (const [index, item] of raw.slice(0, MAX_CONTENT_PAGES).entries()) {
    const record = asRecord(item)
    if (!record) continue
    const tasks = Array.isArray(record.panelTasks) ? record.panelTasks : []
    plan.push({
      pageId: trimmed(record.pageId) || `page-${index + 1}`,
      title: trimmed(record.title, MAX_TITLE_LENGTH),
      goal: text(record.goal),
      panelTasks: [text(tasks[0]), text(tasks[1])],
    })
  }
  return plan
}

function sanitizePage(raw: unknown, index: number): ContentPage | null {
  const record = asRecord(raw)
  if (!record) return null

  const panels: PanelSpec[] = []
  if (Array.isArray(record.panels)) {
    for (const [panelIndex, item] of record.panels.slice(0, MAX_PANELS_PER_PAGE).entries()) {
      const panel = sanitizePanel(item, panelIndex)
      if (panel) panels.push(panel)
    }
  }

  const textBlocks: TextBlock[] = []
  if (Array.isArray(record.textBlocks)) {
    for (const [blockIndex, item] of record.textBlocks.slice(0, MAX_TEXT_BLOCKS).entries()) {
      const block = sanitizeTextBlock(item, blockIndex)
      if (block) textBlocks.push(block)
    }
  }

  return {
    id: trimmed(record.id) || `page-${index + 1}`,
    role: oneOf(record.role, PAGE_ROLES, 'inner'),
    order: Math.max(0, Math.trunc(finiteNumber(record.order, index))),
    templateId: trimmed(record.templateId) || DEFAULT_TEMPLATE_ID,
    panels,
    textBlocks,
    imageIds: uniqueStrings(record.imageIds, MAX_IMAGE_REFS),
    composedImageId: nullableId(record.composedImageId),
    qaStatus: oneOf(record.qaStatus, QA_STATUSES, 'pending'),
  }
}

function sanitizePanel(raw: unknown, index: number): PanelSpec | null {
  const record = asRecord(raw)
  if (!record) return null
  const seed = record.seed
  return {
    id: trimmed(record.id) || `panel-${index + 1}`,
    index: record.index === 1 ? 1 : 0,
    role: oneOf(record.role, PANEL_ROLES, 'body'),
    scene: text(record.scene),
    characterIds: uniqueStrings(record.characterIds, 12),
    action: text(record.action),
    expression: text(record.expression),
    props: uniqueStrings(record.props, 20),
    background: text(record.background),
    composition: text(record.composition),
    textZone: text(record.textZone),
    negativePrompt: text(record.negativePrompt),
    size: trimmed(record.size, 32) || DEFAULT_PANEL_SIZE,
    promptOverride: text(record.promptOverride),
    seed: typeof seed === 'number' && Number.isFinite(seed) ? Math.trunc(seed) : null,
    status: oneOf(record.status, PANEL_STATUSES, 'empty'),
    selectedImageId: nullableId(record.selectedImageId),
    candidateImageIds: uniqueStrings(record.candidateImageIds, MAX_PANEL_CANDIDATES),
    error: typeof record.error === 'string' && record.error ? record.error : null,
  }
}

function sanitizeTextBlock(raw: unknown, index: number): TextBlock | null {
  const record = asRecord(raw)
  if (!record) return null
  return {
    id: trimmed(record.id) || `text-${index + 1}`,
    role: oneOf(record.role, TEXT_ROLES, 'body'),
    panelId: nullableId(record.panelId),
    content: text(record.content),
    x: Math.max(0, finiteNumber(record.x, 0)),
    y: Math.max(0, finiteNumber(record.y, 0)),
    width: Math.max(0, finiteNumber(record.width, 0)),
    height: Math.max(0, finiteNumber(record.height, 0)),
    align: oneOf(record.align, ALIGNS, 'left'),
    fontToken: trimmed(record.fontToken, 80) || 'bodyFont',
    colorToken: trimmed(record.colorToken, 80) || 'titleColor',
    fontSize: Math.max(1, Math.trunc(positiveNumber(record.fontSize, 32))),
    lineHeight: Math.max(0.5, positiveNumber(record.lineHeight, 1.2)),
    maxLines: Math.max(1, Math.trunc(positiveNumber(record.maxLines, 2))),
  }
}

export interface CreateContentPostInput {
  title?: string
  workspaceId?: string
  createdBy?: string
  updatedBy?: string
  visibility?: Visibility
  ipCharacterId?: string | null
  script?: Partial<ContentScript>
  pagePlan?: ContentPagePlan[]
  pages?: ContentPage[]
  caption?: string
  tags?: string[]
}

export async function createContentPost(input: CreateContentPostInput = {}): Promise<ContentPost> {
  const now = Date.now()
  const script: ContentScript = {
    topic: '',
    hook: '',
    body: '',
    turn: '',
    ending: '',
    cta: '',
    ...input.script,
  }
  const post = sanitizeContentPost({
    id: `post-${crypto.randomUUID()}`,
    workspaceId: input.workspaceId ?? DEFAULT_WORKSPACE_ID,
    createdBy: input.createdBy ?? DEFAULT_USER_ID,
    updatedBy: input.updatedBy ?? input.createdBy ?? DEFAULT_USER_ID,
    visibility: input.visibility ?? 'private',
    title: input.title ?? '未命名图文',
    ipCharacterId: input.ipCharacterId ?? null,
    status: 'draft',
    script,
    pagePlan: input.pagePlan ?? [],
    pages: input.pages ?? [],
    caption: input.caption ?? '',
    tags: input.tags ?? [],
    coverPageId: input.pages?.[0]?.id ?? '',
    version: 1,
    createdAt: now,
    updatedAt: now,
  })
  if (!post) throw new Error('图文数据不合法，创建失败')
  await (await getDB()).put('contentPosts', post)
  return post
}

export interface ListContentPostsOptions {
  status?: PostStatus
  workspaceId?: string
}

export async function listContentPosts(options: ListContentPostsOptions = {}): Promise<ContentPost[]> {
  const db = await getDB()
  let rows: ContentPostRecord[]
  if (options.workspaceId) {
    rows = await db.getAllFromIndex('contentPosts', 'by-workspace', options.workspaceId)
  } else if (options.status) {
    rows = await db.getAllFromIndex('contentPosts', 'by-status', options.status)
  } else {
    rows = await db.getAll('contentPosts')
  }
  return rows
    .map(sanitizeContentPost)
    .filter((post): post is ContentPost => post !== null)
    .filter((post) => !options.status || post.status === options.status)
    .filter((post) => !options.workspaceId || post.workspaceId === options.workspaceId)
    .sort((left, right) => right.updatedAt - left.updatedAt)
}

export async function getContentPost(id: string): Promise<ContentPost | null> {
  return sanitizeContentPost(await (await getDB()).get('contentPosts', id))
}

export async function saveContentPost(post: ContentPost): Promise<ContentPost> {
  const clean = sanitizeContentPost(post)
  if (!clean) throw new Error('图文数据不合法，未保存')
  const db = await getDB()
  const tx = db.transaction('contentPosts', 'readwrite')
  const store = tx.objectStore('contentPosts')
  const existing = await store.get(clean.id)
  const next: ContentPost = {
    ...clean,
    createdAt: existing ? timestamp(existing.createdAt, clean.createdAt) : clean.createdAt,
    updatedAt: Date.now(),
  }
  await store.put(next)
  await tx.done
  return next
}

export async function updateContentPostStatus(id: string, status: PostStatus): Promise<ContentPost> {
  if (!POST_STATUSES.includes(status)) throw new Error('未知的图文状态')
  const db = await getDB()
  const tx = db.transaction('contentPosts', 'readwrite')
  const store = tx.objectStore('contentPosts')
  const existing = sanitizeContentPost(await store.get(id))
  if (!existing) {
    await tx.done
    throw new Error('图文不存在，状态未更新')
  }
  const next: ContentPost = { ...existing, status, updatedAt: Date.now() }
  await store.put(next)
  await tx.done
  return next
}

/** 删除图文及其图片、工作流运行、导出包和 QA 记录；模板、素材和工作流定义保留。 */
export async function deleteContentPost(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(
    ['contentPosts', 'contentImages', 'workflowRuns', 'exportPackages', 'qaRecords'],
    'readwrite',
  )

  let imageCursor = await tx.objectStore('contentImages').index('by-post').openCursor(IDBKeyRange.only(id))
  while (imageCursor) {
    await imageCursor.delete()
    imageCursor = await imageCursor.continue()
  }

  let runCursor = await tx.objectStore('workflowRuns').index('by-post').openCursor(IDBKeyRange.only(id))
  while (runCursor) {
    await runCursor.delete()
    runCursor = await runCursor.continue()
  }

  let packageCursor = await tx.objectStore('exportPackages').index('by-post').openCursor(IDBKeyRange.only(id))
  while (packageCursor) {
    await packageCursor.delete()
    packageCursor = await packageCursor.continue()
  }

  let qaCursor = await tx.objectStore('qaRecords').index('by-post').openCursor(IDBKeyRange.only(id))
  while (qaCursor) {
    await qaCursor.delete()
    qaCursor = await qaCursor.continue()
  }

  await tx.objectStore('contentPosts').delete(id)
  await tx.done
}

export interface ContentPostBundle {
  post: ContentPost
  images: ContentImageRecord[]
  runs: WorkflowRunRecord[]
}

/** 备份导入专用：一次事务写入，遇到同 id 直接拒绝，不覆盖现有数据。 */
export async function importContentPostBundle(bundle: ContentPostBundle): Promise<ContentPost> {
  const post = sanitizeContentPost(bundle.post)
  if (!post) throw new Error('导入的图文结构无法识别')
  const images = bundle.images
    .map(sanitizeContentImageRecord)
    .filter((image): image is ContentImageRecord => image !== null)
  const runs = bundle.runs
    .map((run) => sanitizeWorkflowRun(run))
    .filter((run): run is WorkflowRunRecord => run !== null)

  for (const image of images) {
    if (image.postId !== post.id) throw new Error('导入图片不属于该图文')
  }
  for (const run of runs) {
    if (run.postId !== post.id) throw new Error('导入的工作流运行不属于该图文')
  }

  const db = await getDB()
  const tx = db.transaction(['contentPosts', 'contentImages', 'workflowRuns'], 'readwrite')
  const posts = tx.objectStore('contentPosts')
  const imageStore = tx.objectStore('contentImages')
  const runStore = tx.objectStore('workflowRuns')

  if (await posts.get(post.id)) {
    await tx.done
    throw new Error('图文已存在，导入不会覆盖现有数据')
  }
  for (const image of images) {
    if (await imageStore.get(image.id)) {
      await tx.done
      throw new Error('图片 id 冲突，导入不会覆盖现有数据')
    }
  }
  for (const run of runs) {
    if (await runStore.get(run.id)) {
      await tx.done
      throw new Error('运行记录 id 冲突，导入不会覆盖现有数据')
    }
  }

  for (const image of images) await imageStore.put(image)
  for (const run of runs) await runStore.put(run)
  await posts.put(post)
  await tx.done
  return post
}
