/**
 * 图文工作台的本地外壳 store。
 *
 * 这一版只负责 UI 状态和编辑动作；所有会落库、调模型或跑工作流的动作都走
 * WorkbenchApi。默认实现明确抛“未接入”，Wave 2 通过 configureWorkbenchApi
 * 注入真实实现即可，不需要改组件。
 */

import { create } from 'zustand'
import type { BadgeTone } from '@/components/ui'
import {
  CONTENT_WORKFLOW_NODE_IDS,
  type ContentWorkflowNodeId,
  DEFAULT_PANEL_SIZE,
  DEFAULT_TEMPLATE_ID,
  DEFAULT_USER_ID,
  DEFAULT_WORKFLOW_ID,
  DEFAULT_WORKFLOW_VERSION,
  DEFAULT_WORKSPACE_ID,
} from '@/lib/content/constants'
import type {
  ContentPage,
  ContentPagePlan,
  ContentPost,
  ContentScript,
  PanelSpec,
  PostStatus,
  QARecord,
  TextBlock,
  WorkflowDefinition,
  WorkflowNodeType,
  WorkflowRun,
} from '@/lib/content/types'
import { messageOf } from '@/lib/errors'
import type { WorkbenchTab } from './contracts'

export interface WorkbenchCharacterOption {
  id: string
  name: string
}

export interface CreatePostInput {
  title: string
  ipCharacterId: string | null
}

export interface WorkbenchPostBundle {
  post: ContentPost
  run: WorkflowRun | null
  definition: WorkflowDefinition | null
}

/**
 * 工作台依赖的外部能力。组件和 store 只通过它访问仓储、模型和工作流；
 * 主 agent 在 Wave 2 注入实现即可。
 */
export interface WorkbenchApi {
  listPosts: () => Promise<ContentPost[]>
  loadPost: (postId: string) => Promise<WorkbenchPostBundle>
  savePost: (post: ContentPost) => Promise<ContentPost>
  createPost: (input: CreatePostInput) => Promise<ContentPost>
  listCharacters: () => Promise<WorkbenchCharacterOption[]>
  generateScript: (post: ContentPost) => Promise<ContentScript>
  generatePlan: (post: ContentPost) => Promise<ContentPagePlan[]>
  generateSpecs: (post: ContentPost) => Promise<ContentPage[]>
  generatePanelImage: (input: { postId: string; pageId: string; panelId: string }) => Promise<PanelSpec>
  selectPanelImage: (input: { postId: string; pageId: string; panelId: string; imageId: string }) => Promise<PanelSpec>
  renderPage: (input: { postId: string; pageId: string }) => Promise<ContentPage>
  runQA: (post: ContentPost) => Promise<QARecord>
  saveQA: (qa: QARecord) => Promise<QARecord>
  exportPost: (post: ContentPost) => Promise<string>
  runWorkflow: (input: {
    post: ContentPost
    definition: WorkflowDefinition | null
    run: WorkflowRun | null
  }) => Promise<{ post: ContentPost; run: WorkflowRun }>
}

function notConnected(method: string): never {
  throw new Error(`${method} 尚未接入。请通过 configureWorkbenchApi 注入真实实现。`)
}

const defaultWorkbenchApi: WorkbenchApi = {
  listPosts: async () => notConnected('listPosts'),
  loadPost: async () => notConnected('loadPost'),
  savePost: async () => notConnected('savePost'),
  createPost: async () => notConnected('createPost'),
  listCharacters: async () => notConnected('listCharacters'),
  generateScript: async () => notConnected('generateScript'),
  generatePlan: async () => notConnected('generatePlan'),
  generateSpecs: async () => notConnected('generateSpecs'),
  generatePanelImage: async () => notConnected('generatePanelImage'),
  selectPanelImage: async () => notConnected('selectPanelImage'),
  renderPage: async () => notConnected('renderPage'),
  runQA: async () => notConnected('runQA'),
  saveQA: async () => notConnected('saveQA'),
  exportPost: async () => notConnected('exportPost'),
  runWorkflow: async () => notConnected('runWorkflow'),
}

let activeApi: WorkbenchApi = defaultWorkbenchApi

/** Wave 2 在应用启动时注入真实实现。 */
export function configureWorkbenchApi(api: WorkbenchApi): void {
  activeApi = api
  useWorkbenchStore.setState({ apiConfigured: true })
}

export const POST_STATUS_META: Record<PostStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: '草稿', tone: 'muted' },
  script_ready: { label: '剧本完成', tone: 'accent' },
  planned: { label: '页面规划完成', tone: 'accent' },
  spec_ready: { label: '画面脚本完成', tone: 'accent' },
  rendered: { label: '画面完成', tone: 'warn' },
  qa_pending: { label: 'QA 待审', tone: 'warn' },
  approved: { label: '已通过', tone: 'success' },
  exported: { label: '已导出', tone: 'success' },
  blocked: { label: '阻塞', tone: 'danger' },
}

const NODE_META: Record<ContentWorkflowNodeId, { type: WorkflowNodeType; title: string; description: string }> = {
  start: { type: 'start', title: '开始', description: '选题、IP 和模板' },
  script: { type: 'llm', title: '剧本', description: '钩子、展开、反转、收尾' },
  plan: { type: 'llm', title: '页面规划', description: '确定每页任务' },
  spec: { type: 'llm', title: '画面脚本', description: '场景、动作、表情、构图' },
  image: { type: 'image', title: '画面生成', description: '按面板生成候选图' },
  layout: { type: 'tool', title: '排版', description: '画布与文字叠加' },
  qa: { type: 'human', title: 'QA', description: '自动检查与自检' },
  export: { type: 'tool', title: '导出', description: '图片、文案、manifest 打包' },
  end: { type: 'end', title: '完成', description: '导出包可交付' },
}

function createShellWorkflowDefinition(): WorkflowDefinition {
  return {
    id: DEFAULT_WORKFLOW_ID,
    name: '单页两格图文（外壳占位）',
    version: DEFAULT_WORKFLOW_VERSION,
    schemaVersion: 1,
    status: 'approved',
    license: 'owned',
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdBy: DEFAULT_USER_ID,
    updatedBy: DEFAULT_USER_ID,
    visibility: 'private',
    inputs: ['topic', 'ipCharacterId', 'templateId'],
    outputs: ['post', 'exportPackage'],
    nodes: CONTENT_WORKFLOW_NODE_IDS.map((id, index) => ({
      id,
      type: NODE_META[id].type,
      title: NODE_META[id].title,
      description: NODE_META[id].description,
      config: {},
      position: { x: Math.floor(index / 3) * 240, y: (index % 3) * 160 },
    })),
    edges: [],
    createdAt: 0,
    updatedAt: 0,
  }
}

/** 仅用于外壳预览；带“示例数据”标记，不会被当成已保存内容。 */
export function createMockPost(overrides: Partial<ContentPost> = {}): ContentPost {
  const now = Date.now()
  const pageId = 'demo-page-1'

  const panels: PanelSpec[] = [
    {
      id: 'demo-panel-1',
      index: 0,
      role: 'hook',
      scene: '雨夜末班车的站台，车门将关未关，主角回头。',
      characterIds: [],
      action: '主角抓着湿漉漉的扶手，半只脚已经踏上车门。',
      expression: '犹豫，眼神向画面外瞟。',
      props: ['折叠伞', '通勤包'],
      background: '站台顶灯、雨幕、车内暖光',
      composition: '中景，人物靠右，左侧留白给标题。',
      textZone: '上半区标题，下半区两行正文',
      negativePrompt: '多人、文字水印、畸形手指',
      size: DEFAULT_PANEL_SIZE,
      promptOverride: '',
      seed: null,
      status: 'empty',
      selectedImageId: null,
      candidateImageIds: [],
      error: null,
    },
    {
      id: 'demo-panel-2',
      index: 1,
      role: 'turn',
      scene: '车窗映出站台，玻璃上留下一个模糊手印。',
      characterIds: [],
      action: '主角坐在靠窗位置，低头看手机，窗外无人。',
      expression: '放松后的疲惫。',
      props: ['手机', '耳机'],
      background: '车厢内暖光与窗外冷雨对比',
      composition: '近景，窗面占三分之二。',
      textZone: '左下角两行短句',
      negativePrompt: '多人、文字水印、过曝',
      size: DEFAULT_PANEL_SIZE,
      promptOverride: '',
      seed: null,
      status: 'empty',
      selectedImageId: null,
      candidateImageIds: [],
      error: null,
    },
  ]

  const textBlocks: TextBlock[] = [
    {
      id: 'demo-text-1',
      role: 'title',
      panelId: 'demo-panel-1',
      content: '末班车之后',
      x: 88,
      y: 60,
      width: 904,
      height: 150,
      align: 'left',
      fontToken: 'titleFont',
      colorToken: 'titleColor',
      fontSize: 64,
      lineHeight: 1.14,
      maxLines: 2,
    },
    {
      id: 'demo-text-2',
      role: 'body',
      panelId: 'demo-panel-1',
      content: '车门合上的前一秒，我还是回了头。',
      x: 88,
      y: 240,
      width: 904,
      height: 170,
      align: 'left',
      fontToken: 'bodyFont',
      colorToken: 'bodyColor',
      fontSize: 38,
      lineHeight: 1.35,
      maxLines: 3,
    },
    {
      id: 'demo-text-3',
      role: 'title',
      panelId: 'demo-panel-2',
      content: '可站台上，只有雨。',
      x: 88,
      y: 780,
      width: 904,
      height: 150,
      align: 'left',
      fontToken: 'titleFont',
      colorToken: 'titleColor',
      fontSize: 64,
      lineHeight: 1.14,
      maxLines: 2,
    },
    {
      id: 'demo-text-4',
      role: 'body',
      panelId: 'demo-panel-2',
      content: '我把这句话咽回去，假装没有看见玻璃上的手印。',
      x: 88,
      y: 960,
      width: 904,
      height: 170,
      align: 'left',
      fontToken: 'bodyFont',
      colorToken: 'bodyColor',
      fontSize: 38,
      lineHeight: 1.35,
      maxLines: 3,
    },
  ]

  const page: ContentPage = {
    id: pageId,
    role: 'cover',
    order: 0,
    templateId: DEFAULT_TEMPLATE_ID,
    panels,
    textBlocks,
    imageIds: [],
    composedImageId: null,
    qaStatus: 'pending',
  }

  const base: ContentPost = {
    id: 'demo-post-1',
    title: '末班车之后',
    ipCharacterId: null,
    status: 'draft',
    script: {
      topic: '错过末班车的人，在空站台上看见另一个自己',
      hook: '车门合上的前一秒，我还是回了头。',
      body: '站台只剩雨声和广告灯箱的电流声。',
      turn: '车窗里映出的站台上，站着一个和我穿一样外套的人。',
      ending: '第二天，我在同一节车厢玻璃上看见一个手印。',
      cta: '你赶末班车时，会回头吗？',
    },
    pagePlan: [
      {
        pageId,
        title: '末班车之后',
        goal: '用两格建立“回头”的悔意，并在第二格埋下异常。',
        panelTasks: ['车门将关，主角回头', '车窗上的手印与空站台'],
      },
    ],
    pages: [page],
    caption: '雨夜、末班车，和一个不该出现在站台上的人。',
    tags: ['短篇', '雨夜', '通勤'],
    coverPageId: pageId,
    version: 1,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdBy: DEFAULT_USER_ID,
    updatedBy: DEFAULT_USER_ID,
    visibility: 'private',
    createdAt: now - 86_400_000,
    updatedAt: now,
  }

  return { ...base, ...overrides }
}

function createShellRun(post: ContentPost): WorkflowRun {
  const now = Date.now()
  return {
    id: 'demo-run-1',
    postId: post.id,
    workflowId: DEFAULT_WORKFLOW_ID,
    workflowVersion: DEFAULT_WORKFLOW_VERSION,
    status: 'idle',
    nodeStates: {},
    currentNodeId: null,
    startedAt: null,
    finishedAt: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  }
}

const initialPost = createMockPost()
const initialDefinition = createShellWorkflowDefinition()
const initialRun = createShellRun(initialPost)

/** 首页/列表在没有真实数据时可用的示例图文；带“示例数据”标记。 */
export const SAMPLE_POSTS: ContentPost[] = [initialPost]

function firstSelection(post: ContentPost): { selectedPageId: string | null; selectedPanelId: string | null } {
  const page = [...post.pages].sort((left, right) => left.order - right.order)[0] ?? null
  return { selectedPageId: page?.id ?? null, selectedPanelId: page?.panels[0]?.id ?? null }
}

function replacePanel(post: ContentPost, pageId: string, panelId: string, next: PanelSpec): ContentPost {
  return {
    ...post,
    pages: post.pages.map((page) =>
      page.id === pageId
        ? { ...page, panels: page.panels.map((panel) => (panel.id === panelId ? next : panel)) }
        : page,
    ),
  }
}

function replacePage(post: ContentPost, next: ContentPage): ContentPost {
  return { ...post, pages: post.pages.map((page) => (page.id === next.id ? next : page)) }
}

const NODE_TAB: Record<ContentWorkflowNodeId, WorkbenchTab> = {
  start: 'page',
  script: 'script',
  plan: 'page',
  spec: 'spec',
  image: 'spec',
  layout: 'text',
  qa: 'qa',
  export: 'qa',
  end: 'qa',
}

interface WorkbenchState {
  posts: ContentPost[]
  postsLoading: boolean
  postsError: string | null
  postsAreSample: boolean
  post: ContentPost | null
  run: WorkflowRun | null
  definition: WorkflowDefinition | null
  qa: QARecord | null
  characters: WorkbenchCharacterOption[]
  charactersLoading: boolean
  charactersError: string | null
  selectedPageId: string | null
  selectedPanelId: string | null
  activeTab: WorkbenchTab
  selectedNodeId: string | null
  loading: boolean
  saving: boolean
  running: boolean
  exporting: boolean
  qaRunning: boolean
  dirty: boolean
  isMockData: boolean
  apiConfigured: boolean
  error: string | null

  setApi: (api: WorkbenchApi) => void
  setPost: (post: ContentPost) => void
  setRun: (run: WorkflowRun | null) => void
  setDefinition: (definition: WorkflowDefinition | null) => void
  hydrate: (input: {
    post: ContentPost
    run?: WorkflowRun | null
    definition?: WorkflowDefinition | null
    isMockData?: boolean
  }) => void
  clearError: () => void

  selectPage: (pageId: string) => void
  selectPanel: (panelId: string) => void
  setActiveTab: (tab: WorkbenchTab) => void
  selectNode: (nodeId: string) => void

  updateScript: (patch: Partial<ContentScript>) => void
  updatePagePlan: (pageId: string, patch: Partial<ContentPagePlan>) => void
  updatePanelSpec: (pageId: string, panelId: string, patch: Partial<PanelSpec>) => void
  updateTextBlock: (pageId: string, blockId: string, patch: Partial<TextBlock>) => void

  loadPost: (postId: string) => Promise<void>
  loadPosts: () => Promise<void>
  loadCharacters: () => Promise<void>
  createPost: (input: CreatePostInput) => Promise<ContentPost>
  save: () => Promise<void>
  runWorkflow: () => Promise<void>
  retryNode: (nodeId: string) => Promise<void>
  generateScript: () => Promise<void>
  generatePlan: () => Promise<void>
  generateSpecs: () => Promise<void>
  generatePanelImage: (pageId: string, panelId: string) => Promise<void>
  selectPanelImage: (pageId: string, panelId: string, imageId: string) => Promise<void>
  renderPage: (pageId: string) => Promise<void>
  runQA: () => Promise<void>
  saveQA: (qa: QARecord) => Promise<void>
  exportPost: () => Promise<string>
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => {
  const currentPost = (): ContentPost => {
    const post = get().post
    if (!post) throw new Error('当前没有打开的图文')
    return post
  }

  return {
    posts: SAMPLE_POSTS,
    postsLoading: false,
    postsError: null,
    postsAreSample: true,
    post: initialPost,
    run: initialRun,
    definition: initialDefinition,
    qa: null,
    characters: [],
    charactersLoading: false,
    charactersError: null,
    selectedPageId: initialPost.pages[0]?.id ?? null,
    selectedPanelId: initialPost.pages[0]?.panels[0]?.id ?? null,
    activeTab: 'script',
    selectedNodeId: null,
    loading: false,
    saving: false,
    running: false,
    exporting: false,
    qaRunning: false,
    dirty: false,
    isMockData: true,
    apiConfigured: false,
    error: null,

    setApi: configureWorkbenchApi,
    setPost: (post) =>
      set((state) => ({
        post,
        isMockData: false,
        dirty: false,
        ...(state.selectedPageId && post.pages.some((page) => page.id === state.selectedPageId)
          ? {}
          : firstSelection(post)),
      })),
    setRun: (run) => set({ run }),
    setDefinition: (definition) => set({ definition }),

    hydrate: ({ post, run = null, definition, isMockData = false }) =>
      set((state) => ({
        post,
        run,
        definition: definition === undefined ? state.definition : definition,
        qa: null,
        ...firstSelection(post),
        activeTab: 'script',
        selectedNodeId: run?.currentNodeId ?? null,
        dirty: false,
        error: null,
        isMockData,
      })),

    clearError: () => set({ error: null }),

    selectPage: (pageId) => {
      const post = get().post
      const page = post?.pages.find((item) => item.id === pageId)
      if (!page) return
      set({
        selectedPageId: pageId,
        selectedPanelId: page.panels[0]?.id ?? null,
      })
    },

    selectPanel: (panelId) => {
      const post = get().post
      if (!post) return
      for (const page of post.pages) {
        if (page.panels.some((panel) => panel.id === panelId)) {
          set({ selectedPageId: page.id, selectedPanelId: panelId, activeTab: 'spec' })
          return
        }
      }
    },

    setActiveTab: (activeTab) => set({ activeTab }),

    selectNode: (nodeId) => {
      const tab = NODE_TAB[nodeId as ContentWorkflowNodeId]
      set({ selectedNodeId: nodeId, ...(tab ? { activeTab: tab } : {}) })
    },

    updateScript: (patch) => {
      const post = get().post
      if (!post) return
      set({ post: { ...post, script: { ...post.script, ...patch } }, dirty: true, qa: null })
    },

    updatePagePlan: (pageId, patch) => {
      const post = get().post
      if (!post) return
      set({
        post: {
          ...post,
          pagePlan: post.pagePlan.map((plan) => (plan.pageId === pageId ? { ...plan, ...patch } : plan)),
        },
        dirty: true,
        qa: null,
      })
    },

    updatePanelSpec: (pageId, panelId, patch) => {
      const post = get().post
      if (!post) return
      const page = post.pages.find((item) => item.id === pageId)
      const panel = page?.panels.find((item) => item.id === panelId)
      if (!panel) return
      set({ post: replacePanel(post, pageId, panelId, { ...panel, ...patch }), dirty: true, qa: null })
    },

    updateTextBlock: (pageId, blockId, patch) => {
      const post = get().post
      if (!post) return
      set({
        post: {
          ...post,
          pages: post.pages.map((page) =>
            page.id === pageId
              ? {
                  ...page,
                  textBlocks: page.textBlocks.map((block) => (block.id === blockId ? { ...block, ...patch } : block)),
                }
              : page,
          ),
        },
        dirty: true,
        qa: null,
      })
    },

    loadPost: async (postId) => {
      set({ loading: true, error: null })
      try {
        const bundle = await activeApi.loadPost(postId)
        set((state) => ({
          post: bundle.post,
          run: bundle.run,
          definition: bundle.definition ?? state.definition,
          qa: null,
          ...firstSelection(bundle.post),
          activeTab: 'script',
          selectedNodeId: bundle.run?.currentNodeId ?? null,
          loading: false,
          dirty: false,
          isMockData: false,
        }))
      } catch (cause) {
        set({ loading: false, error: messageOf(cause) })
        throw cause
      }
    },

    loadCharacters: async () => {
      set({ charactersLoading: true, charactersError: null })
      try {
        const characters = await activeApi.listCharacters()
        set({ characters, charactersLoading: false })
      } catch (cause) {
        set({ characters: [], charactersLoading: false, charactersError: messageOf(cause) })
      }
    },

    loadPosts: async () => {
      set({ postsLoading: true, postsError: null })
      try {
        const posts = await activeApi.listPosts()
        set({ posts, postsLoading: false, postsAreSample: false })
      } catch (cause) {
        set({ postsLoading: false, postsError: messageOf(cause) })
      }
    },

    createPost: async (input) => {
      set({ saving: true, error: null })
      try {
        const created = await activeApi.createPost(input)
        const bundle = await activeApi.loadPost(created.id)
        const post = bundle.post
        set((state) => ({
          post,
          posts: [post, ...state.posts],
          postsAreSample: false,
          run: bundle.run,
          definition: bundle.definition ?? state.definition,
          qa: null,
          ...firstSelection(post),
          activeTab: 'script',
          selectedNodeId: bundle.run?.currentNodeId ?? null,
          saving: false,
          dirty: false,
          isMockData: false,
        }))
        return post
      } catch (cause) {
        set({ saving: false, error: messageOf(cause) })
        throw cause
      }
    },

    save: async () => {
      const post = currentPost()
      set({ saving: true, error: null })
      try {
        const saved = await activeApi.savePost(post)
        set((state) => ({
          post: saved,
          posts: state.posts.map((item) => (item.id === saved.id ? saved : item)),
          postsAreSample: false,
          saving: false,
          dirty: false,
          isMockData: false,
        }))
      } catch (cause) {
        set({ saving: false, error: messageOf(cause) })
        throw cause
      }
    },

    runWorkflow: async () => {
      const post = currentPost()
      const run = get().run
      const definition = get().definition
      set({ running: true, error: null })
      try {
        const result = await activeApi.runWorkflow({ post, definition, run })
        const nextTab = result.run.currentNodeId
          ? NODE_TAB[result.run.currentNodeId as ContentWorkflowNodeId]
          : undefined
        set({
          post: result.post,
          run: result.run,
          running: false,
          dirty: false,
          isMockData: false,
          qa: null,
          selectedNodeId: result.run.currentNodeId ?? get().selectedNodeId,
          ...(nextTab ? { activeTab: nextTab } : {}),
        })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    retryNode: async (nodeId) => {
      const post = currentPost()
      set({ running: true, error: null })
      try {
        switch (nodeId) {
          case 'script': {
            const script = await activeApi.generateScript(post)
            set({ post: { ...post, script }, dirty: true, qa: null })
            break
          }
          case 'plan': {
            const pagePlan = await activeApi.generatePlan(post)
            set({ post: { ...post, pagePlan }, dirty: true, qa: null })
            break
          }
          case 'spec': {
            const pages = await activeApi.generateSpecs(post)
            set({ post: { ...post, pages }, dirty: true, qa: null })
            break
          }
          case 'image': {
            const pageId = get().selectedPageId ?? post.pages[0]?.id ?? null
            const panelId =
              get().selectedPanelId ?? post.pages.find((page) => page.id === pageId)?.panels[0]?.id ?? null
            if (!pageId || !panelId) throw new Error('请先在画布或页面序列中选择要重试的画面')
            const panel = await activeApi.generatePanelImage({ postId: post.id, pageId, panelId })
            set({ post: replacePanel(post, pageId, panelId, panel), dirty: true, qa: null })
            break
          }
          case 'layout': {
            const pageId = get().selectedPageId ?? post.pages[0]?.id ?? null
            if (!pageId) throw new Error('请先选择要重新排版的页面')
            const page = await activeApi.renderPage({ postId: post.id, pageId })
            set({ post: replacePage(post, page), dirty: true, qa: null })
            break
          }
          case 'qa': {
            const qa = await activeApi.runQA(get().post ?? post)
            set({ qa })
            break
          }
          case 'export': {
            await activeApi.exportPost(get().post ?? post)
            break
          }
          default:
            throw new Error(`节点「${nodeId}」暂不支持单独重试`)
        }
        set({ running: false })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    generateScript: async () => {
      const post = currentPost()
      set({ running: true, error: null })
      try {
        const script = await activeApi.generateScript(post)
        set({ post: { ...post, script }, running: false, dirty: true, qa: null })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    generatePlan: async () => {
      const post = currentPost()
      set({ running: true, error: null })
      try {
        const pagePlan = await activeApi.generatePlan(post)
        set({ post: { ...post, pagePlan }, running: false, dirty: true, qa: null })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    generateSpecs: async () => {
      const post = currentPost()
      set({ running: true, error: null })
      try {
        const pages = await activeApi.generateSpecs(post)
        set({ post: { ...post, pages }, running: false, dirty: true, qa: null })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    generatePanelImage: async (pageId, panelId) => {
      const post = currentPost()
      set({ running: true, error: null })
      try {
        const panel = await activeApi.generatePanelImage({ postId: post.id, pageId, panelId })
        set({ post: replacePanel(post, pageId, panelId, panel), running: false, dirty: true, qa: null })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    selectPanelImage: async (pageId, panelId, imageId) => {
      const post = currentPost()
      set({ running: true, error: null })
      try {
        const panel = await activeApi.selectPanelImage({ postId: post.id, pageId, panelId, imageId })
        set({ post: replacePanel(post, pageId, panelId, panel), running: false, dirty: true, qa: null })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    renderPage: async (pageId) => {
      const post = currentPost()
      set({ running: true, error: null })
      try {
        const page = await activeApi.renderPage({ postId: post.id, pageId })
        set({ post: replacePage(post, page), running: false, dirty: true, qa: null })
      } catch (cause) {
        set({ running: false, error: messageOf(cause) })
        throw cause
      }
    },

    runQA: async () => {
      const post = currentPost()
      set({ qaRunning: true, error: null })
      try {
        const qa = await activeApi.runQA(post)
        set({ qa, qaRunning: false })
      } catch (cause) {
        set({ qaRunning: false, error: messageOf(cause) })
        throw cause
      }
    },

    saveQA: async (qa) => {
      const post = currentPost()
      set({ qaRunning: true, error: null })
      try {
        const saved = await activeApi.saveQA(qa)
        const targetPageId = saved.pageId ?? post.pages[0]?.id ?? null
        set({
          qa: saved,
          post: {
            ...post,
            status: saved.status === 'passed' ? 'approved' : 'qa_pending',
            pages: post.pages.map((page) => (page.id === targetPageId ? { ...page, qaStatus: saved.status } : page)),
          },
          qaRunning: false,
          dirty: false,
        })
      } catch (cause) {
        set({ qaRunning: false, error: messageOf(cause) })
        throw cause
      }
    },

    exportPost: async () => {
      const post = currentPost()
      set({ exporting: true, error: null })
      try {
        const packageId = await activeApi.exportPost(post)
        set({ exporting: false })
        return packageId
      } catch (cause) {
        set({ exporting: false, error: messageOf(cause) })
        throw cause
      }
    },
  }
})
