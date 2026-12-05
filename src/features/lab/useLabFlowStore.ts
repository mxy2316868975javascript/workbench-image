import { create } from 'zustand'
import { setActiveProjectId } from '@/lib/active-project'
import { type CharacterCard, listCharacters } from '@/lib/characters'
import { type ComicDraft, createComicId } from '@/lib/comic'
import {
  applyPanelScenes,
  buildPlanFromContent,
  type CreativePlan,
  creativePlanToComicDraft,
  generatePanelScenes,
  type PanelSceneTarget,
} from '@/lib/creativePlan'
import { putComicImageDataUrl } from '@/lib/db/comicImages'
import { saveProjectDraft } from '@/lib/db/projectDraft'
import { createProject } from '@/lib/db/projects'
import type { ProjectRecord } from '@/lib/db/types'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import {
  assessNoteContent,
  buildNoteContent,
  type ContentPage,
  groupContentPages,
  type NoteCharacterCandidate,
  type NoteDeliveryMode,
  type NoteSegment,
  type NoteStructureDraft,
  type ParsedNoteContent,
} from '@/lib/noteContent'
import { type NoteVisionResult, parseNoteImages, parseNoteStructure } from '@/lib/noteVision'
import { extractXhsNote, type XhsNote } from '@/lib/xhs'
import {
  createLabFlow,
  describeNode,
  type LabFlowAction,
  type LabFlowState,
  type LabNodeId,
  type LabNodeStatus,
  type LabSubstepStatus,
  labFlowReducer,
  runningSubstep,
} from './workflow/model'

export interface LabStoryboardResult {
  plan: CreativePlan
  draft: ComicDraft
  pages: number
  panels: number
}

export interface LabFlowStore {
  // 领域状态
  link: string
  note: XhsNote | null
  vision: NoteVisionResult | null
  content: ParsedNoteContent | null
  characters: CharacterCard[]
  charactersError: string | null
  charactersLoading: boolean
  selectedCardId: string | null
  selectedCandidateId: string | null
  /** 用户是否明确选择“让 AI 决定”，用于摘要和确认入口 */
  characterSkipped: boolean
  /** 已生成分镜后角色又被更改，需要重新生成分镜才能应用到全篇 */
  characterDirty: boolean
  delivery: NoteDeliveryMode
  styleOverride: string
  negativeOverride: string
  manualCopy: string
  /** 当前内容是否来自手动粘贴，用于来源/视觉节点的摘要 */
  manualSource: boolean
  warnings: string[]
  error: string | null
  notice: string | null
  storyboard: LabStoryboardResult | null
  project: ProjectRecord | null
  savedReferences: number
  referenceFailures: number
  pickerOpen: boolean
  running: 'parse' | 'generate' | null
  /** 每次重新开始时递增，用于重播画布入场；不进入会话快照 */
  resetNonce: number
  flow: LabFlowState

  // 同步编辑
  setLink: (value: string) => void
  setManualCopy: (value: string) => void
  setDelivery: (value: NoteDeliveryMode) => void
  setStyleOverride: (value: string) => void
  setNegativeOverride: (value: string) => void
  selectNode: (node: LabNodeId) => void
  openPicker: () => void
  closePicker: () => void
  selectCard: (card: CharacterCard | null) => void
  selectCandidate: (id: string | null) => void
  confirmCharacter: () => void
  updateSegment: (id: string, patch: Partial<Pick<NoteSegment, 'text' | 'selected'>>) => void

  // 异步流程
  loadCharacters: () => Promise<void>
  parse: () => Promise<void>
  generate: () => Promise<void>
  stop: () => void
  reset: () => void
  applyManualCopy: () => void
  restructure: () => void
}

interface DomainSnapshot {
  link: string
  note: XhsNote | null
  vision: NoteVisionResult | null
  content: ParsedNoteContent | null
  selectedCardId: string | null
  selectedCandidateId: string | null
  characterSkipped: boolean
  characterDirty: boolean
  delivery: NoteDeliveryMode
  styleOverride: string
  negativeOverride: string
  manualCopy: string
  manualSource: boolean
  warnings: string[]
  error: string | null
  notice: string | null
  storyboard: LabStoryboardResult | null
  project: ProjectRecord | null
  savedReferences: number
  referenceFailures: number
  pickerOpen: boolean
  running: 'parse' | 'generate' | null
}

const INITIAL_DOMAIN: DomainSnapshot = {
  link: '',
  note: null,
  vision: null,
  content: null,
  selectedCardId: null,
  selectedCandidateId: null,
  characterSkipped: false,
  characterDirty: false,
  delivery: 'verbatim',
  styleOverride: '',
  negativeOverride: '',
  manualCopy: '',
  manualSource: false,
  warnings: [],
  error: null,
  notice: null,
  storyboard: null,
  project: null,
  savedReferences: 0,
  referenceFailures: 0,
  pickerOpen: false,
  running: null,
}

let abortRef: AbortController | null = null

function isAborted(cause: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (cause instanceof AppError && cause.kind === 'aborted')
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))]
}

function textContext(signal: AbortSignal) {
  return {
    endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    model: ENDPOINTS.text.model,
    signal,
  }
}

export const useLabFlowStore = create<LabFlowStore>((set, get) => {
  const dispatch = (action: LabFlowAction) => {
    set((state) => ({ flow: labFlowReducer(state.flow, action) }))
  }

  const startNode = (node: LabNodeId) => dispatch({ type: 'node/start', node })

  const finishNode = (node: LabNodeId, status: LabNodeStatus, error?: string | null) =>
    dispatch({ type: 'node/finish', node, status, error })

  const startSub = (node: LabNodeId, substep: string) => dispatch({ type: 'substep/start', node, substep })

  const finishSub = (node: LabNodeId, substep: string, status: LabSubstepStatus = 'success', detail?: string | null) =>
    dispatch({ type: 'substep/finish', node, substep, status, detail })

  const progressSub = (node: LabNodeId, substep: string, done: number, total: number, detail?: string) =>
    dispatch({ type: 'substep/progress', node, substep, done, total, detail })

  const cancelRunning = (node: LabNodeId, status: LabNodeStatus = 'idle') => {
    const current = get().flow.nodes[node]
    const active = runningSubstep(current)
    if (active) finishSub(node, active.id, 'canceled', '已停止')
    finishNode(node, status)
  }

  const markCharacterReady = (content: ParsedNoteContent, library: CharacterCard[], libraryError: string | null) => {
    dispatch({ type: 'node/reset', nodes: ['character'] })
    finishSub(
      'character',
      'library',
      libraryError ? 'warning' : 'success',
      libraryError ?? `${library.length} 张角色卡`,
    )
    finishSub('character', 'match', 'success', `${content.characters.length} 个候选`)
    finishNode('character', 'ready')
  }

  const finishContentNode = (content: ParsedNoteContent, warnings: string[], fallbackReason?: string) => {
    dispatch({ type: 'node/reset', nodes: ['content'] })
    if (fallbackReason) {
      finishSub('content', 'structure', 'skipped', fallbackReason)
    }
    finishSub('content', 'segments', 'success', `${content.segments.length} 段`)
    const qualityStatus: LabSubstepStatus = content.quality.usable && warnings.length === 0 ? 'success' : 'warning'
    finishSub(
      'content',
      'quality',
      qualityStatus,
      `${content.quality.chars} 字${content.quality.usable ? '' : ' · 正文不足'}`,
    )
    finishNode('content', qualityStatus === 'success' ? 'success' : 'warning')
  }

  return {
    ...INITIAL_DOMAIN,
    characters: [],
    charactersError: null,
    charactersLoading: false,
    resetNonce: 0,
    flow: createLabFlow(),

    setLink: (value) => set({ link: value }),
    setManualCopy: (value) => set({ manualCopy: value }),
    setDelivery: (value) => set({ delivery: value }),
    setStyleOverride: (value) => set({ styleOverride: value }),
    setNegativeOverride: (value) => set({ negativeOverride: value }),
    selectNode: (node) => dispatch({ type: 'node/select', node }),
    openPicker: () => {
      set({ pickerOpen: true })
      void get().loadCharacters()
    },
    closePicker: () => set({ pickerOpen: false }),

    selectCard: (card) => {
      const state = get()
      set({
        selectedCardId: card?.id ?? null,
        selectedCandidateId: null,
        characterSkipped: !card,
        characterDirty: Boolean(state.storyboard) || state.characterDirty,
        characters:
          card && !state.characters.some((item) => item.id === card.id)
            ? [...state.characters, card]
            : state.characters,
      })
      if (!state.content) return
      if (card) {
        finishSub('character', 'select', 'success', card.name)
        finishNode('character', 'success')
      } else {
        finishSub('character', 'select', 'skipped', '让 AI 根据内容设计')
        finishNode('character', 'success')
      }
    },

    selectCandidate: (id) => {
      const state = get()
      const candidate = state.content?.characters.find((item) => item.id === id) ?? null
      set({
        selectedCandidateId: candidate?.id ?? null,
        selectedCardId: null,
        characterSkipped: !candidate,
        characterDirty: Boolean(state.storyboard) || state.characterDirty,
      })
      if (!state.content) return
      if (candidate) {
        finishSub('character', 'select', 'success', candidate.name)
        finishNode('character', 'success')
      } else {
        finishSub('character', 'select', 'skipped', '让 AI 根据内容设计')
        finishNode('character', 'success')
      }
    },

    confirmCharacter: () => {
      const state = get()
      const name = getSelectedCard(state)?.name ?? getSelectedCandidate(state)?.name
      if (!name) return
      set({ characterSkipped: false, characterDirty: Boolean(state.storyboard) || state.characterDirty })
      finishSub('character', 'select', 'success', name)
      finishNode('character', 'success')
    },

    updateSegment: (id, patch) => {
      const state = get()
      if (!state.content) return
      const segments = state.content.segments.map((segment) => (segment.id === id ? { ...segment, ...patch } : segment))
      const next = { ...state.content, segments }
      const quality = assessNoteContent(next)
      set({
        content: { ...next, quality },
        warnings: unique([...quality.warnings, ...(state.vision?.warnings ?? [])]),
      })
    },

    loadCharacters: async () => {
      const state = get()
      set({ charactersLoading: true })
      try {
        const cards = await listCharacters()
        const active = cards.filter((card) => card.archived !== 1)
        set({ characters: active, charactersError: null, charactersLoading: false })
        if (state.content) {
          finishSub('character', 'library', 'success', `${active.length} 张角色卡`)
        }
      } catch (cause) {
        const message = messageOf(cause)
        set({ charactersError: message, charactersLoading: false })
        if (state.content) {
          finishSub('character', 'library', 'warning', `读取角色卡失败：${message}`)
        }
      }
    },

    parse: async () => {
      if (get().running) return
      const raw = get().link.trim()
      if (!raw) {
        set({ error: '先粘贴小红书分享链接', notice: null })
        dispatch({ type: 'node/select', node: 'source' })
        return
      }

      const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
      const controller = new AbortController()
      abortRef?.abort()
      abortRef = controller
      const signal = controller.signal

      set((state) => ({
        ...INITIAL_DOMAIN,
        link: state.link,
        manualCopy: state.manualCopy,
        styleOverride: state.styleOverride,
        negativeOverride: state.negativeOverride,
        running: 'parse',
        pickerOpen: false,
      }))
      dispatch({
        type: 'node/reset',
        nodes: ['source', 'vision', 'content', 'character', 'storyboard', 'save', 'done'],
      })
      startNode('source')
      startSub('source', 'link')
      finishSub('source', 'link', 'success', url)
      startSub('source', 'extract')

      let activeNode: LabNodeId = 'source'
      let currentNote: XhsNote | null = null

      try {
        const note = await extractXhsNote(url, signal)
        if (isAborted(null, signal)) {
          cancelRunning('source')
          set({ notice: '已停止解析' })
          return
        }
        currentNote = note
        set({ note })
        finishSub('source', 'extract', 'success', `《${note.title || '未命名笔记'}》· ${note.images.length} 张图`)
        finishNode('source', 'success')

        activeNode = 'vision'
        startNode('vision')
        startSub('vision', 'recognize')
        const totalImages = Math.min(note.images.length, 18)
        progressSub('vision', 'recognize', 0, totalImages, totalImages > 0 ? `0/${totalImages} 张` : '没有配图')
        const vision = await parseNoteImages(
          textContext(signal),
          { title: note.title, tags: note.tags, images: note.images },
          {
            onProgress: (done, total) => progressSub('vision', 'recognize', done, total, `${done}/${total} 张`),
          },
        )
        if (isAborted(null, signal)) {
          cancelRunning('vision')
          set({ notice: '已停止解析' })
          return
        }
        set({ vision })
        finishSub(
          'vision',
          'recognize',
          vision.warnings.length > 0 ? 'warning' : 'success',
          totalImages > 0 ? `已解析 ${totalImages} 张` : '没有配图',
        )
        startSub('vision', 'merge')
        finishSub(
          'vision',
          'merge',
          totalImages > 0 ? 'success' : 'skipped',
          totalImages > 0 ? undefined : '没有配图可汇总',
        )
        finishNode('vision', vision.warnings.length > 0 ? 'warning' : 'success')

        activeNode = 'content'
        startNode('content')
        startSub('content', 'structure')
        const looksCourseware = /(课件|PPT|ppt|教程|课程|幼儿园|教案|培训)/.test(`${note.title} ${note.tags.join(' ')}`)
        const hasText = vision.images.some((image) => image.textBlocks.length > 0)
        let structureDraft: NoteStructureDraft | undefined
        const structureWarnings: string[] = []

        if (!looksCourseware && hasText) {
          set({ notice: '正在整理文案结构…' })
          try {
            structureDraft = await parseNoteStructure(
              textContext(signal),
              { title: note.title, author: note.author, tags: note.tags, desc: note.desc },
              vision.images,
            )
            if (isAborted(null, signal)) {
              cancelRunning('content')
              set({ notice: '已停止解析' })
              return
            }
            finishSub('content', 'structure', 'success')
          } catch (cause) {
            if (isAborted(cause, signal)) {
              cancelRunning('content')
              set({ notice: '已停止解析' })
              return
            }
            const message = messageOf(cause)
            structureWarnings.push(`结构整理失败：${message}`)
            finishSub('content', 'structure', 'warning', `结构整理失败：${message}`)
          }
        } else {
          finishSub(
            'content',
            'structure',
            'skipped',
            looksCourseware ? '课件类跳过结构整理' : '没有图片文字，跳过结构整理',
          )
        }

        startSub('content', 'segments')
        const nextContent = buildNoteContent(note, vision.images, structureDraft)
        if (isAborted(null, signal)) {
          cancelRunning('content')
          set({ notice: '已停止解析' })
          return
        }
        finishSub('content', 'segments', 'success', `${nextContent.segments.length} 段`)

        startSub('content', 'quality')
        const nextWarnings = unique([...vision.warnings, ...structureWarnings, ...nextContent.quality.warnings])
        finishSub(
          'content',
          'quality',
          nextContent.quality.usable && nextWarnings.length === 0 ? 'success' : 'warning',
          `${nextContent.quality.chars} 字${nextContent.quality.usable ? '' : ' · 正文不足'}`,
        )
        set({
          content: nextContent,
          delivery: nextContent.structure.delivery.recommended,
          selectedCandidateId: nextContent.characters[0]?.id ?? null,
          selectedCardId: null,
          characterSkipped: false,
          characterDirty: false,
          warnings: nextWarnings,
          notice: null,
        })
        finishNode('content', nextWarnings.length > 0 ? 'warning' : 'success')
        markCharacterReady(nextContent, get().characters, get().charactersError)
        dispatch({ type: 'node/select', node: 'content' })
      } catch (cause) {
        if (isAborted(cause, signal)) {
          cancelRunning(activeNode)
          set({ notice: '已停止解析' })
          return
        }
        const message = messageOf(cause)
        set({ error: message })
        finishNode(activeNode, 'error', message)
        dispatch({ type: 'node/select', node: activeNode })

        // 笔记已读到但视觉模型失败时，保留“仅用笔记说明文案”的兜底内容。
        if (activeNode === 'vision' && currentNote) {
          const fallback = buildNoteContent(currentNote, [])
          set({
            content: fallback,
            delivery: fallback.structure.delivery.recommended,
            vision: null,
            warnings: fallback.quality.warnings,
            selectedCandidateId: fallback.characters[0]?.id ?? null,
            selectedCardId: null,
          })
          finishContentNode(fallback, fallback.quality.warnings, '视觉解析失败，跳过结构整理')
          markCharacterReady(fallback, get().characters, get().charactersError)
          dispatch({ type: 'node/select', node: 'content' })
        }
      } finally {
        if (abortRef === controller) {
          abortRef = null
          set({ running: null })
        }
      }
    },

    generate: async () => {
      if (get().running) return
      const state = get()
      const content = state.content
      if (!content) {
        set({ error: '还没有可用文案：请先解析或手动粘贴文案。' })
        dispatch({ type: 'node/select', node: 'content' })
        return
      }
      const pages = groupContentPages(content, state.delivery)
      if (!content.quality.usable || pages.length === 0) {
        set({ error: '还没有可用文案：请勾选或补全至少一个片段。' })
        dispatch({ type: 'node/select', node: 'content' })
        return
      }
      if (pages.reduce((sum, page) => sum + page.units.length, 0) < 2) {
        set({ error: '至少选择两段文案，保证每页两格都有内容。' })
        dispatch({ type: 'node/select', node: 'content' })
        return
      }
      if (!isEndpointConfigured(ENDPOINTS.text)) {
        set({ error: '未配置文本模型，无法生成画面描述。' })
        dispatch({ type: 'node/select', node: 'storyboard' })
        return
      }

      const controller = new AbortController()
      abortRef?.abort()
      abortRef = controller
      const signal = controller.signal
      const selectedCard = state.characters.find((card) => card.id === state.selectedCardId) ?? null
      const selectedCandidate = content.characters.find((item) => item.id === state.selectedCandidateId) ?? null

      // 直接点生成时沿用当前选择；没有选择就记录为“让 AI 决定”，避免流程完成后角色节点仍停在待确认。
      if (state.flow.nodes.character.status === 'ready') {
        const chosen = selectedCard?.name.trim() || selectedCandidate?.name.trim() || ''
        if (chosen) {
          set({ characterSkipped: false })
          finishSub('character', 'select', 'success', chosen)
        } else {
          set({ characterSkipped: true })
          finishSub('character', 'select', 'skipped', '未指定角色，由分镜模型设计')
        }
        finishNode('character', 'success')
      }

      set({
        running: 'generate',
        error: null,
        notice: null,
        storyboard: null,
        project: null,
        savedReferences: 0,
        referenceFailures: 0,
        pickerOpen: false,
        characterDirty: false,
      })
      dispatch({ type: 'node/reset', nodes: ['storyboard', 'save', 'done'] })

      let activeNode: LabNodeId = 'storyboard'

      try {
        startNode('storyboard')
        startSub('storyboard', 'plan')
        const candidateCast = selectedCandidate
          ? {
              id: createComicId('cast'),
              cardId: null,
              name: selectedCandidate.name,
              description: selectedCandidate.description || '主角，外貌、服装和标志物保持全篇一致。',
              referenceIds: [],
            }
          : null
        const plan = buildPlanFromContent({
          content,
          pages,
          character: selectedCard,
          castMember: candidateCast,
          styleOverride: state.styleOverride.trim() || undefined,
          negativePromptOverride: state.negativeOverride.trim() || undefined,
        })
        const targets: PanelSceneTarget[] = plan.pages.flatMap((page, pageIndex) =>
          page.panels.flatMap((panel, panelIndex) =>
            panel.sourceText.trim() ? [{ pageIndex, panelIndex, text: panel.sourceText }] : [],
          ),
        )
        if (targets.length === 0) {
          throw new AppError({ kind: 'validation', message: '没有可生成的画格，请检查文案片段。' })
        }
        finishSub('storyboard', 'plan', 'success', `${plan.pages.length} 页 · ${targets.length} 格`)

        startSub('storyboard', 'model')
        const scenes = await generatePanelScenes(textContext(signal), {
          source: plan.source,
          targets,
          character: selectedCard,
          characterName: selectedCandidate?.name,
          characterDescription: selectedCandidate?.description,
          style:
            state.styleOverride.trim() || selectedCard?.style || selectedCandidate?.style || content.style.style || '',
          negativePrompt: state.negativeOverride.trim() || undefined,
        })
        if (isAborted(null, signal)) {
          cancelRunning('storyboard')
          set({ notice: '已停止生成' })
          return
        }
        finishSub('storyboard', 'model', 'success')

        startSub('storyboard', 'validate')
        finishSub('storyboard', 'validate', 'success', `${scenes.panels.length}/${targets.length} 格`)

        startSub('storyboard', 'apply')
        const planWithScenes = applyPanelScenes(plan, targets, scenes.panels)
        const finalPlan =
          selectedCard || selectedCandidate ? planWithScenes : { ...planWithScenes, visual: scenes.visual }
        const draft = creativePlanToComicDraft(finalPlan, {
          character: selectedCard,
          castMember: candidateCast,
          styleOverride: state.styleOverride.trim() || undefined,
          negativePromptOverride: state.negativeOverride.trim() || undefined,
        })
        set({
          storyboard: {
            plan: finalPlan,
            draft,
            pages: finalPlan.pages.length,
            panels: targets.length,
          },
        })
        finishSub('storyboard', 'apply', 'success', `${finalPlan.pages.length} 页 · ${targets.length} 格`)
        finishNode('storyboard', 'success')

        activeNode = 'save'
        startNode('save')
        startSub('save', 'project')
        const project = await createProject(finalPlan.concept.title, draft, {
          tab: 'canvas',
          pageId: draft.pages[0]?.id ?? 'page-1',
        })
        set({ project })
        if (isAborted(null, signal)) {
          cancelRunning('save', 'ready')
          set({ notice: '已停止生成，项目已创建' })
          return
        }
        finishSub('save', 'project', 'success', `《${project.name}》`)

        const saveWarnings: string[] = []
        let savedReferences = 0
        let referenceFailures = 0

        if (selectedCandidate) {
          const referenceIds = selectedCandidate.referenceImageIds.slice(0, 2)
          const total = referenceIds.length
          startSub('save', 'references')
          progressSub('save', 'references', 0, total, total > 0 ? `0/${total} 张` : '没有参考图')
          const savedIds: string[] = []
          for (let index = 0; index < referenceIds.length; index += 1) {
            const imageId = referenceIds[index]
            if (!imageId) continue
            const image = content.images.find((item) => item.id === imageId)
            if (!image) {
              referenceFailures += 1
              progressSub('save', 'references', index + 1, total, `已保存 ${savedReferences}/${total} 张`)
              continue
            }
            try {
              const record = await putComicImageDataUrl({
                projectId: project.id,
                kind: 'reference',
                dataUrl: image.dataUrl,
              })
              if (record) {
                savedIds.push(record.id)
                savedReferences += 1
              } else {
                referenceFailures += 1
              }
            } catch {
              referenceFailures += 1
            }
            progressSub('save', 'references', index + 1, total, `已保存 ${savedReferences}/${total} 张`)
          }
          if (isAborted(null, signal)) {
            cancelRunning('save', 'ready')
            set({ notice: '已停止生成，项目已创建' })
            return
          }
          set({ savedReferences, referenceFailures })
          finishSub(
            'save',
            'references',
            referenceFailures > 0 ? 'warning' : total > 0 ? 'success' : 'skipped',
            total > 0 ? `已保存 ${savedReferences}/${total} 张` : '没有参考图',
          )
          if (referenceFailures > 0) {
            saveWarnings.push(`${referenceFailures} 张参考图保存失败`)
          }

          if (savedIds.length > 0) {
            startSub('save', 'draft')
            const nextDraft: ComicDraft = {
              ...draft,
              cast: draft.cast.map((member, index) => (index === 0 ? { ...member, referenceIds: savedIds } : member)),
            }
            try {
              await saveProjectDraft(project.id, nextDraft, {
                tab: 'canvas',
                pageId: draft.pages[0]?.id ?? 'page-1',
              })
              finishSub('save', 'draft', 'success', `${savedIds.length} 张参考图已写入草稿`)
            } catch (cause) {
              const message = messageOf(cause)
              saveWarnings.push(`草稿写入失败：${message}`)
              finishSub('save', 'draft', 'warning', `草稿写入失败：${message}`)
            }
          } else {
            finishSub('save', 'draft', 'skipped', '没有可写入的参考图')
          }
        } else {
          finishSub('save', 'references', 'skipped', '未选择角色参考图')
          finishSub('save', 'draft', 'skipped', '初始草稿已随项目创建')
        }

        startSub('save', 'activate')
        try {
          setActiveProjectId(project.id)
          finishSub('save', 'activate', 'success', project.id)
        } catch (cause) {
          saveWarnings.push(`切换当前项目失败：${messageOf(cause)}`)
          finishSub('save', 'activate', 'warning', messageOf(cause))
        }

        const saveStatus: LabNodeStatus = saveWarnings.length > 0 ? 'warning' : 'success'
        finishNode('save', saveStatus)
        if (saveWarnings.length > 0) {
          set({ warnings: unique([...get().warnings, ...saveWarnings]) })
        }

        dispatch({ type: 'node/reset', nodes: ['done'] })
        finishNode('done', saveStatus)
        dispatch({ type: 'node/select', node: 'done' })
        set({ notice: '分镜已保存，可进入生图工作台。' })
      } catch (cause) {
        if (isAborted(cause, signal)) {
          cancelRunning(activeNode, activeNode === 'save' && get().project ? 'ready' : 'idle')
          set({ notice: '已停止生成' })
          return
        }
        const message = messageOf(cause)
        set({ error: message })
        finishNode(activeNode, 'error', message)
        dispatch({ type: 'node/select', node: activeNode })
      } finally {
        if (abortRef === controller) {
          abortRef = null
          set({ running: null })
        }
      }
    },

    stop: () => {
      abortRef?.abort()
      const state = get()
      const active = state.flow.active
      if (active) {
        cancelRunning(active, active === 'save' && state.project ? 'ready' : 'idle')
      }
      if (state.running) {
        set({ running: null, notice: '已停止' })
      }
    },

    reset: () => {
      abortRef?.abort()
      abortRef = null
      set((state) => ({ ...INITIAL_DOMAIN, flow: createLabFlow(), resetNonce: state.resetNonce + 1 }))
    },

    applyManualCopy: () => {
      if (get().running) return
      const text = get().manualCopy.trim()
      if (!text) {
        set({ error: '先粘贴文案' })
        dispatch({ type: 'node/select', node: 'source' })
        return
      }
      const fakeNote: XhsNote = { url: '', title: '', desc: text, author: '', tags: [], images: [] }
      const next = buildNoteContent(fakeNote, [])
      set((state) => ({
        ...INITIAL_DOMAIN,
        link: state.link,
        manualCopy: state.manualCopy,
        styleOverride: state.styleOverride,
        negativeOverride: state.negativeOverride,
        content: next,
        delivery: 'verbatim',
        manualSource: true,
        selectedCandidateId: null,
        selectedCardId: null,
        characterSkipped: false,
        characterDirty: false,
        warnings: next.quality.warnings,
        notice: `已使用手动文案：${next.segments.length} 个片段。`,
      }))
      dispatch({
        type: 'node/reset',
        nodes: ['source', 'vision', 'content', 'character', 'storyboard', 'save', 'done'],
      })

      finishSub('source', 'link', 'skipped', '使用手动文案')
      finishSub('source', 'extract', 'skipped', '未读取链接')
      finishNode('source', 'success')

      finishSub('vision', 'recognize', 'skipped', '使用手动文案')
      finishSub('vision', 'merge', 'skipped', '使用手动文案')
      finishNode('vision', 'skipped')

      finishContentNode(next, next.quality.warnings, '手动文案，跳过结构整理')
      markCharacterReady(next, get().characters, get().charactersError)
      dispatch({ type: 'node/select', node: 'content' })
    },

    restructure: () => {
      if (get().running) return
      const state = get()
      if (!state.note || !state.content) return
      const next = buildNoteContent(state.note, state.content.images)
      const nextWarnings = unique([...next.quality.warnings, ...(state.vision?.warnings ?? [])])
      set({
        content: next,
        delivery: next.structure.delivery.recommended,
        manualSource: false,
        characterSkipped: false,
        warnings: nextWarnings,
        notice: `已按图片重新整理：${next.structure.sections.length} 个章节，${next.segments.length} 个片段。`,
      })
      finishContentNode(next, nextWarnings)
      markCharacterReady(next, get().characters, get().charactersError)
      dispatch({ type: 'node/select', node: 'content' })
    },
  }
})

export function getSelectedCard(state: LabFlowStore): CharacterCard | null {
  return state.characters.find((card) => card.id === state.selectedCardId) ?? null
}

export function getSelectedCandidate(state: LabFlowStore): NoteCharacterCandidate | null {
  return state.content?.characters.find((item) => item.id === state.selectedCandidateId) ?? null
}

export function getContentPages(state: LabFlowStore): ContentPage[] {
  return state.content ? groupContentPages(state.content, state.delivery) : []
}

export function canGenerateStoryboard(state: LabFlowStore): boolean {
  const pages = getContentPages(state)
  return Boolean(
    state.content?.quality.usable &&
      pages.length > 0 &&
      pages.reduce((sum, page) => sum + page.units.length, 0) >= 2 &&
      isEndpointConfigured(ENDPOINTS.text) &&
      !state.running,
  )
}

/** 节点摘要；所有值从当前领域状态派生，编辑后立即生效。 */
export function nodeSummary(state: LabFlowStore, node: LabNodeId): string {
  const pages = state.content ? groupContentPages(state.content, state.delivery).length : 0
  const selectedCard = getSelectedCard(state)
  const selectedCandidate = getSelectedCandidate(state)
  return describeNode(node, {
    link: state.link,
    manualSource: state.manualSource,
    note: state.note,
    vision: state.vision,
    content: state.content,
    pages,
    selectedCardName: selectedCard?.name ?? null,
    selectedCandidateName: selectedCandidate?.name ?? null,
    characterSkipped: state.characterSkipped,
    characterDirty: state.characterDirty,
    storyboard: state.storyboard ? { pages: state.storyboard.pages, panels: state.storyboard.panels } : null,
    projectName: state.project?.name ?? null,
  })
}
