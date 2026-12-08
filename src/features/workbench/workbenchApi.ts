/**
 * 工作台真实 API：把内容领域、IndexedDB、模型客户端、渲染和导出接到 UI。
 * 组件只通过 useWorkbenchStore 的 WorkbenchApi 调用这里，不直接碰 DB 或端点。
 */

import { buildCharacterTextProfile, getCharacter, listCharacters } from '@/lib/characters'
import {
  DEFAULT_PANEL_SIZE,
  DEFAULT_TWO_PANEL_TEMPLATE,
  M1_PAGE_COUNT,
  MAX_PANEL_CANDIDATES,
} from '@/lib/content/constants'
import { createPagePlan, createContentPost as createPostModel } from '@/lib/content/domain/factory'
import { markPostEdited } from '@/lib/content/domain/state'
import type { ExportPageImage } from '@/lib/content/export/manifest'
import { buildExportPackageZip, exportPackageFilename } from '@/lib/content/export/package'
import { generatePanelCandidates } from '@/lib/content/generation/image'
import {
  emptyPanelSpecs,
  emptyScript,
  generatePagePlan,
  generatePanelSpecs,
  generateScript,
} from '@/lib/content/generation/text'
import { runAutoChecks } from '@/lib/content/qa/checks'
import { renderContentPageToPng } from '@/lib/content/render/page'
import { buildTextBlocks, seedFromPost } from '@/lib/content/render/template'
import type {
  ContentPage,
  ContentPagePlan,
  ContentPost,
  ContentScript,
  NodeExecutor,
  PanelSpec,
  QARecord,
  WorkflowDefinition,
  WorkflowRun,
} from '@/lib/content/types'
import { DEFAULT_CONTENT_WORKFLOW } from '@/lib/content/workflow/defaultWorkflow'
import { createDefaultNodeRegistry } from '@/lib/content/workflow/executors/defaults'
import { registerExecutor } from '@/lib/content/workflow/registry'
import { confirmNode, createWorkflowRun, retryNode, runNextNode } from '@/lib/content/workflow/runner'
import { getContentImage, putContentImage } from '@/lib/db/contentImages'
import { getContentPost, listContentPosts, saveContentPost } from '@/lib/db/contentRepo'
import { saveExportPackage } from '@/lib/db/exportPackages'
import { listQARecordsByPost, saveQARecord } from '@/lib/db/qaRepo'
import {
  getWorkflowDefinition,
  listWorkflowRunsByPost,
  saveWorkflowDefinition,
  saveWorkflowRun,
} from '@/lib/db/workflowRepo'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { blobToDataUrl, dataUrlToBlob, loadImage } from '@/lib/image-data'
import { downloadBlob } from '@/lib/zip'
import { characterReferenceIds, loadReferenceImages } from './ipProfile'
import type { CreatePostInput, WorkbenchApi, WorkbenchCharacterOption, WorkbenchPostBundle } from './useWorkbenchStore'
import { configureWorkbenchApi } from './useWorkbenchStore'

const DEFAULT_CANDIDATE_COUNT = 2
const DEFAULT_FONT = DEFAULT_TWO_PANEL_TEMPLATE.tokens.titleFont

function textContext(signal?: AbortSignal) {
  return {
    endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    model: ENDPOINTS.text.model,
    signal,
  }
}

function assertImageEndpoint(): void {
  if (!isEndpointConfigured(ENDPOINTS.image)) {
    throw new Error('图片端点未配置，无法生成画面')
  }
}

async function characterFor(post: ContentPost) {
  return post.ipCharacterId ? getCharacter(post.ipCharacterId) : null
}

async function scriptPromptContext(post: ContentPost) {
  const card = await characterFor(post)
  return {
    ipName: card?.name ?? null,
    ipDescription: card ? buildCharacterTextProfile(card) : null,
    style: card?.style ?? null,
  }
}

async function ensureDefinition(): Promise<WorkflowDefinition> {
  const existing = await getWorkflowDefinition(DEFAULT_CONTENT_WORKFLOW.id)
  if (existing) return existing
  await saveWorkflowDefinition(DEFAULT_CONTENT_WORKFLOW)
  return DEFAULT_CONTENT_WORKFLOW
}

async function ensureRun(postId: string, definition: WorkflowDefinition): Promise<WorkflowRun> {
  const runs = await listWorkflowRunsByPost(postId)
  const latest = runs[0]
  if (latest && latest.workflowVersion === definition.version) return latest
  const run = createWorkflowRun({ postId, definition })
  await saveWorkflowRun(run)
  return run
}

async function blobSize(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    try {
      return { width: bitmap.width, height: bitmap.height }
    } finally {
      bitmap.close()
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = await loadImage(url)
    return { width: image.naturalWidth, height: image.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function pageImages(page: ContentPage): Promise<Record<string, HTMLImageElement | null>> {
  const result: Record<string, HTMLImageElement | null> = {}
  for (const panel of page.panels) {
    if (!panel.selectedImageId) {
      result[panel.id] = null
      continue
    }
    const record = await getContentImage(panel.selectedImageId)
    if (!record) {
      result[panel.id] = null
      continue
    }
    try {
      result[panel.id] = await loadImage(await blobToDataUrl(record.blob))
    } catch {
      result[panel.id] = null
    }
  }
  return result
}

async function generateScriptForPost(post: ContentPost, signal?: AbortSignal): Promise<ContentScript> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    return emptyScript(post.script.topic || post.title)
  }
  const context = await scriptPromptContext(post)
  return generateScript(textContext(signal), {
    topic: post.script.topic || post.title,
    ...context,
  })
}

async function generatePlanForPost(post: ContentPost, signal?: AbortSignal): Promise<ContentPagePlan[]> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    return post.pages.map((page) => createPagePlan({ pageId: page.id, title: post.title, panelTasks: ['', ''] }))
  }
  const context = await scriptPromptContext(post)
  const plans = await generatePagePlan(textContext(signal), {
    script: post.script,
    pageCount: Math.max(1, post.pages.length || M1_PAGE_COUNT),
    ipName: context.ipName,
    templateName: DEFAULT_TWO_PANEL_TEMPLATE.name,
  })
  return plans.map((plan, index) => ({ ...plan, pageId: post.pages[index]?.id ?? plan.pageId }))
}

async function generateSpecsForPost(post: ContentPost, signal?: AbortSignal): Promise<ContentPage[]> {
  const plan =
    post.pagePlan.length > 0
      ? post.pagePlan
      : post.pages.map((page) => createPagePlan({ pageId: page.id, title: post.title, panelTasks: ['', ''] }))
  const card = await characterFor(post)
  const context = await scriptPromptContext(post)
  const generated = isEndpointConfigured(ENDPOINTS.text)
    ? await generatePanelSpecs(textContext(signal), {
        script: post.script,
        plan,
        ipName: context.ipName,
        style: context.style,
        characters: card ? [{ id: card.id, name: card.name, description: buildCharacterTextProfile(card) }] : [],
      })
    : plan.map((item, index) => emptyPanelSpecs(item, index === plan.length - 1))

  return post.pages.map((page, index) => {
    const source = generated[index] ?? []
    const panels = page.panels.map((panel, panelIndex) => {
      const next = source[panelIndex] ?? panel
      return {
        ...next,
        id: panel.id,
        selectedImageId: null,
        candidateImageIds: [],
        status: 'empty' as const,
        error: null,
      }
    })
    const nextPage: ContentPage = {
      ...page,
      panels,
      textBlocks: page.textBlocks.filter((block) => block.content.trim()),
      imageIds: [],
      composedImageId: null,
      qaStatus: 'pending',
    }
    return {
      ...nextPage,
      textBlocks: buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, nextPage, seedFromPost(post, nextPage)),
    }
  })
}

async function generatePanelForPost(
  post: ContentPost,
  pageId: string,
  panelId: string,
  signal?: AbortSignal,
): Promise<{ post: ContentPost; panel: PanelSpec }> {
  assertImageEndpoint()
  const page = post.pages.find((item) => item.id === pageId)
  const panel = page?.panels.find((item) => item.id === panelId)
  if (!page || !panel) throw new Error('找不到要生成的面板')

  const card = await characterFor(post)
  const references = card ? await loadReferenceImages(characterReferenceIds(card)) : []
  const candidates = await generatePanelCandidates({
    endpoint: { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
    model: ENDPOINTS.image.model,
    panel,
    references,
    referenceMode: ENDPOINTS.image.refMode,
    count: Math.min(DEFAULT_CANDIDATE_COUNT, MAX_PANEL_CANDIDATES),
    signal,
    logLabel: '内容工作台面板',
  })

  const candidateIds: string[] = []
  for (const candidate of candidates) {
    const blob = dataUrlToBlob(candidate.dataUrl)
    const size = await blobSize(blob)
    const id = `content-image-${crypto.randomUUID()}`
    await putContentImage({
      id,
      postId: post.id,
      pageId,
      panelId,
      kind: 'candidate',
      blob,
      mime: blob.type || 'image/png',
      width: size.width,
      height: size.height,
      createdAt: Date.now(),
      prompt: panel.promptOverride || panel.scene,
      negativePrompt: panel.negativePrompt,
      seed: candidate.seed,
    })
    candidateIds.push(id)
  }

  const nextPanel: PanelSpec = {
    ...panel,
    size: panel.size || DEFAULT_PANEL_SIZE,
    candidateImageIds: candidateIds,
    selectedImageId: panel.selectedImageId ?? candidateIds[0] ?? null,
    status: candidateIds.length > 0 ? 'ready' : 'error',
    error: candidateIds.length > 0 ? null : '端点没有返回可用图片',
  }
  const nextPage: ContentPage = {
    ...page,
    panels: page.panels.map((item) => (item.id === panelId ? nextPanel : item)),
    imageIds: [...new Set([...page.imageIds, ...candidateIds])],
  }
  const nextPost = markPostEdited({
    ...post,
    pages: post.pages.map((item) => (item.id === pageId ? nextPage : item)),
  })
  await saveContentPost(nextPost)
  return { post: nextPost, panel: nextPanel }
}

async function generateImagesForPost(post: ContentPost, signal?: AbortSignal): Promise<ContentPost> {
  let next = post
  for (const page of post.pages) {
    for (const panel of page.panels) {
      if (!panel.scene.trim()) continue
      const result = await generatePanelForPost(next, page.id, panel.id, signal)
      next = result.post
    }
  }
  return next
}

async function renderPageForPost(post: ContentPost, pageId: string): Promise<{ post: ContentPost; page: ContentPage }> {
  const page = post.pages.find((item) => item.id === pageId)
  if (!page) throw new Error('找不到要排版的页面')

  const withText: ContentPage = {
    ...page,
    textBlocks: buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, page, seedFromPost(post, page)),
  }
  const bytes = await renderContentPageToPng(
    withText,
    DEFAULT_TWO_PANEL_TEMPLATE,
    await pageImages(withText),
    DEFAULT_FONT,
  )
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' })
  const id = `content-composed-${crypto.randomUUID()}`
  await putContentImage({
    id,
    postId: post.id,
    pageId,
    panelId: null,
    kind: 'composed',
    blob,
    mime: 'image/png',
    width: DEFAULT_TWO_PANEL_TEMPLATE.canvas.width,
    height: DEFAULT_TWO_PANEL_TEMPLATE.canvas.height,
    createdAt: Date.now(),
  })
  const nextPage: ContentPage = {
    ...withText,
    composedImageId: id,
    imageIds: [...new Set([...withText.imageIds, id])],
  }
  const nextPost = markPostEdited({
    ...post,
    status:
      post.status === 'draft' || post.status === 'script_ready' || post.status === 'planned' ? 'rendered' : post.status,
    pages: post.pages.map((item) => (item.id === pageId ? nextPage : item)),
  })
  await saveContentPost(nextPost)
  return { post: nextPost, page: nextPage }
}

async function runQAForPost(post: ContentPost): Promise<QARecord> {
  const page = [...post.pages].sort((left, right) => left.order - right.order)[0] ?? null
  const imageUrls: Record<string, string> = {}
  if (page) {
    for (const panel of page.panels) {
      if (!panel.selectedImageId) continue
      const record = await getContentImage(panel.selectedImageId)
      if (record) imageUrls[panel.selectedImageId] = 'loaded'
    }
  }
  const existing = (await listQARecordsByPost(post.id))[0] ?? null
  const qa = runAutoChecks({
    post,
    page,
    template: DEFAULT_TWO_PANEL_TEMPLATE,
    imageUrls,
    assets: [],
    existing,
    id: `qa-${post.id}`,
  })
  await saveQARecord(qa)
  const nextPost = markPostEdited({
    ...post,
    status: qa.status === 'passed' ? 'approved' : 'qa_pending',
    pages: post.pages.map((item) => (page && item.id === page.id ? { ...item, qaStatus: qa.status } : item)),
  })
  await saveContentPost(nextPost)
  return qa
}

async function exportPostForPost(post: ContentPost): Promise<string> {
  const qa = (await listQARecordsByPost(post.id))[0] ?? (await runQAForPost(post))
  const images: ExportPageImage[] = []
  const ordered = [...post.pages].sort((left, right) => left.order - right.order)
  for (const page of ordered) {
    const withText: ContentPage = {
      ...page,
      textBlocks: buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, page, seedFromPost(post, page)),
    }
    const data = await renderContentPageToPng(
      withText,
      DEFAULT_TWO_PANEL_TEMPLATE,
      await pageImages(withText),
      DEFAULT_FONT,
    )
    images.push({
      id: `page-${page.id}`,
      pageId: page.id,
      panelId: null,
      width: DEFAULT_TWO_PANEL_TEMPLATE.canvas.width,
      height: DEFAULT_TWO_PANEL_TEMPLATE.canvas.height,
      license: 'generated',
      data,
    })
  }

  const result = buildExportPackageZip({
    post,
    template: DEFAULT_TWO_PANEL_TEMPLATE,
    qa,
    images,
    assets: [],
  })
  await saveExportPackage(result.pkg)
  downloadBlob(result.blob, exportPackageFilename())
  await saveContentPost({ ...post, status: 'exported' })
  return result.pkg.id
}

function createContentExecutors(): {
  registry: ReturnType<typeof createDefaultNodeRegistry>
} {
  const registry = createDefaultNodeRegistry({
    renderContentPage: async ({ context }) => {
      const pageId = context.post.pages[0]?.id
      if (!pageId) return { status: 'error', error: '没有可排版的页面' }
      const result = await renderPageForPost(context.post, pageId)
      await context.savePost(result.post)
      return { status: 'success', summary: '已生成 1080×1440 成页' }
    },
    buildExportPackage: async ({ context }) => {
      await exportPostForPost(context.post)
      return { status: 'success', summary: '导出包已生成' }
    },
  })

  const llmExecutor: NodeExecutor = {
    type: 'llm',
    async run(node, context) {
      const stage = typeof node.config.stage === 'string' ? node.config.stage : ''
      if (stage === 'script') {
        const script = await generateScriptForPost(context.post, context.signal)
        await context.savePost(markPostEdited({ ...context.post, script, status: 'script_ready' }))
        return { status: 'success', summary: '剧本已生成' }
      }
      if (stage === 'plan') {
        const pagePlan = await generatePlanForPost(context.post, context.signal)
        await context.savePost(markPostEdited({ ...context.post, pagePlan, status: 'planned' }))
        return { status: 'success', summary: `已规划 ${pagePlan.length} 页` }
      }
      if (stage === 'spec') {
        const pages = await generateSpecsForPost(context.post, context.signal)
        await context.savePost(markPostEdited({ ...context.post, pages, status: 'spec_ready' }))
        return { status: 'success', summary: '画面脚本已生成' }
      }
      return { status: 'error', error: `未知的 LLM 阶段：${stage || '空'}` }
    },
  }

  const imageExecutor: NodeExecutor = {
    type: 'image',
    async run(_node, context) {
      const next = await generateImagesForPost(context.post, context.signal)
      await context.savePost(next)
      return { status: 'success', summary: '候选画面已生成' }
    },
  }

  registerExecutor(registry, llmExecutor)
  registerExecutor(registry, imageExecutor)
  return { registry }
}

export const workbenchApi: WorkbenchApi = {
  listPosts: () => listContentPosts(),

  loadPost: async (postId): Promise<WorkbenchPostBundle> => {
    const post = await getContentPost(postId)
    if (!post) throw new Error('图文不存在或已被删除')
    const definition = await ensureDefinition()
    const run = await ensureRun(post.id, definition)
    return { post, run, definition }
  },

  savePost: async (post) => saveContentPost(post),

  createPost: async (input: CreatePostInput) => {
    const post = createPostModel({
      title: input.title,
      ipCharacterId: input.ipCharacterId,
      template: DEFAULT_TWO_PANEL_TEMPLATE,
    })
    const saved = await saveContentPost(post)
    const definition = await ensureDefinition()
    await saveWorkflowRun(createWorkflowRun({ postId: saved.id, definition }))
    return saved
  },

  listCharacters: async (): Promise<WorkbenchCharacterOption[]> => {
    const cards = await listCharacters()
    return cards.filter((card) => !card.archived).map((card) => ({ id: card.id, name: card.name }))
  },

  generateScript: (post) => generateScriptForPost(post),
  generatePlan: (post) => generatePlanForPost(post),
  generateSpecs: (post) => generateSpecsForPost(post),

  generatePanelImage: async ({ postId, pageId, panelId }) => {
    const post = await getContentPost(postId)
    if (!post) throw new Error('图文不存在')
    const result = await generatePanelForPost(post, pageId, panelId)
    return result.panel
  },

  selectPanelImage: async ({ postId, pageId, panelId, imageId }) => {
    const post = await getContentPost(postId)
    const page = post?.pages.find((item) => item.id === pageId)
    const panel = page?.panels.find((item) => item.id === panelId)
    if (!post || !page || !panel) throw new Error('找不到要选图的面板')
    const nextPanel: PanelSpec = { ...panel, selectedImageId: imageId, status: 'ready', error: null }
    const nextPage = {
      ...page,
      panels: page.panels.map((item) => (item.id === panelId ? nextPanel : item)),
      imageIds: [...new Set([...page.imageIds, imageId])],
    }
    await saveContentPost(
      markPostEdited({ ...post, pages: post.pages.map((item) => (item.id === pageId ? nextPage : item)) }),
    )
    return nextPanel
  },

  renderPage: async ({ postId, pageId }) => {
    const post = await getContentPost(postId)
    if (!post) throw new Error('图文不存在')
    const result = await renderPageForPost(post, pageId)
    return result.page
  },

  runQA: (post) => runQAForPost(post),

  saveQA: async (qa) => {
    await saveQARecord(qa)
    const post = await getContentPost(qa.postId)
    if (post) {
      const targetPageId = qa.pageId ?? post.pages[0]?.id ?? null
      await saveContentPost({
        ...post,
        status: qa.status === 'passed' ? 'approved' : 'qa_pending',
        pages: post.pages.map((page) => (page.id === targetPageId ? { ...page, qaStatus: qa.status } : page)),
      })
    }
    return qa
  },

  exportPost: (post) => exportPostForPost(post),

  runWorkflow: async ({ post, definition, run }) => {
    const activeDefinition = definition ?? DEFAULT_CONTENT_WORKFLOW
    let currentRun = run ?? createWorkflowRun({ postId: post.id, definition: activeDefinition })
    if (currentRun.status === 'waiting_human' && currentRun.currentNodeId) {
      currentRun = confirmNode(currentRun, currentRun.currentNodeId)
    }
    if (currentRun.status === 'error' && currentRun.currentNodeId) {
      currentRun = retryNode(currentRun, currentRun.currentNodeId, { definition: activeDefinition })
    }
    if (currentRun.status === 'success' || currentRun.status === 'canceled') {
      return { post, run: currentRun }
    }

    const { registry } = createContentExecutors()
    const savePost = async (next: ContentPost) => {
      await saveContentPost(next)
    }
    const saveRun = async (next: WorkflowRun) => {
      await saveWorkflowRun(next)
    }

    let result = await runNextNode({
      definition: activeDefinition,
      run: currentRun,
      post,
      registry,
      savePost,
      saveRun,
    })
    await saveWorkflowRun(result.run)

    // 单步执行会停在人工节点；没有人工节点时继续跑，直到暂停、失败或完成。
    let guard = 0
    while (result.run.status === 'idle' && result.nodeId && guard < 20) {
      result = await runNextNode({
        definition: activeDefinition,
        run: result.run,
        post: result.post,
        registry,
        savePost,
        saveRun,
      })
      await saveWorkflowRun(result.run)
      guard += 1
    }

    return { post: result.post, run: result.run }
  },
}

export function installWorkbenchApi(): void {
  configureWorkbenchApi(workbenchApi)
}
