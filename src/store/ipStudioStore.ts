/**
 * 个人 IP 工坊 Store：照片、原型、资产、版本和交付。
 *
 * 生成复用主 store 的任务队列；IP 数据存独立的 IndexedDB 仓库。
 * 所有硬门禁（授权、照片可用、风格能力、冻结版本、重试上限）都在这里执行，
 * UI 只是门禁的可视化，不能绕过。
 */
import { useSyncExternalStore } from 'react'
import { useExternalStoreSelector } from './selector'
import { mainStorePort } from './store'
import type { MainStorePort } from './ports'
import type { GenParams } from '../lib/types'
import {
  deleteIpAsset,
  deleteIpPhoto,
  deleteIpProject,
  getIpAsset,
  loadIpAssets,
  loadIpPhotos,
  loadIpProjects,
  loadLegacyIpCharacters,
  saveIpAsset,
  saveIpPhoto,
  saveIpProject,
  saveLegacyIpCharacters,
} from '../lib/db/ip-studio'
import {
  assetFileName,
  buildAcceptanceRecord,
  buildAssetGate,
  buildGroupProfile,
  buildManifest,
  buildPrototypeGate,
  createDraftSpec,
  createInputBrief,
  createLegacyAnchor,
  createLegacyProject,
  createRelease,
  deriveDraftFromFrozen,
  freezeDraft,
  getActiveFrozenSpec,
  getCurrentDraft,
  getCurrentRelease,
  getSpecByLabel,
  nextDraftVersion,
  nextFrozenVersion,
  nextReleaseVersion,
  releaseStatusFromAssets,
  sanitizeAssetId,
  sanitizeProject,
  uniqueAssetId,
} from '../lib/ip-studio/contracts'
import { assetPrefersAlpha, assetRequiresAlpha, assetTargetSize, resolveGenBackground } from '../lib/ip-studio/asset-forms'
import { getIpStyle, styleReferenceMode } from '../lib/ip-studio/styles'
import { buildAssetPrompt, buildNegativePrompt, buildPrototypePrompt } from '../lib/ip-studio/prompts'
import { importIpLibraryJson } from '../lib/ip-library'
import { listIpTemplates, templateToIpFields } from '../lib/ip-template'
import { computeImageFacts } from '../lib/ip-studio/image-facts'
import {
  INITIAL_QUICK_IP_STATE,
  QUICK_IP_STEP_LABELS,
  waitForTaskCompletion,
  type QuickIpInput,
  type QuickIpState,
  type QuickIpStep,
} from '../lib/ip-studio/quick'
import { applyVisibleTraits, precheckIpPhotos, type IpPhotoPrecheckResult } from '../lib/ip-studio/precheck'
import { assignPhotoRole, composePreviewSheet, normalizeIpPhotoFiles, prepareIpPhoto } from '../lib/ip-studio/photos'
import { buildDeliveryZip, type IpDeliveryZipResult } from '../lib/ip-studio/export'
import { validateIpDelivery } from '../lib/ip-studio/validation'
import {
  IP_MAX_PROJECTS,
  IP_MAX_RETRIES,
  type GroupIpProfile,
  type IpAsset,
  type IpAssetQa,
  type IpAssetRequest,
  type IpCharacterSpec,
  type IpIdentityLock,
  type IpInputBrief,
  type IpPhoto,
  type IpProject,
  type IpRelease,
  type IpStyleId,
  type IpValidationResult,
} from '../lib/ip-studio/types'

export interface IpStudioAppState {
  loaded: boolean
  projects: IpProject[]
  activeProjectId: string | null
  /** 当前项目的照片/资产；其他项目按需加载。 */
  photos: IpPhoto[]
  assets: IpAsset[]
  /** 反推组图可选的投影，只包含有 approved_anchor 的 IP。 */
  groupProfiles: GroupIpProfile[]
  busy: string | null
  error?: string
  notice?: string
  /** 快速创建 IP 的进度；完整流程不使用 */
  quick: QuickIpState
}

const INITIAL_STATE: IpStudioAppState = {
  loaded: false,
  projects: [],
  activeProjectId: null,
  photos: [],
  assets: [],
  groupProfiles: [],
  busy: null,
  quick: { ...INITIAL_QUICK_IP_STATE },
}

function sortProjects(projects: IpProject[]): IpProject[] {
  return [...projects].sort((a, b) => b.updatedAt - a.updatedAt)
}

function imageParams(size: [number, number] | undefined, form: IpAssetFormLike, background?: string): GenParams {
  return {
    size: size ? `${size[0]}x${size[1]}` : '1024x1024',
    quality: 'high',
    background: resolveGenBackground(form, background),
    output_format: 'png',
  }
}

type IpAssetFormLike = Parameters<typeof assetPrefersAlpha>[0]

function taskDone(record: { status: string } | undefined): boolean {
  return record?.status === 'completed' || record?.status === 'partial'
}

function allQaPass(qa: IpAssetQa): boolean {
  return [qa.anchor, qa.styleRules, qa.framing, qa.noText, qa.facts, qa.alpha].every(
    (value) => value === 'pass',
  )
}

function anyQaFail(qa: IpAssetQa): boolean {
  return [qa.anchor, qa.styleRules, qa.framing, qa.noText, qa.facts, qa.alpha].some(
    (value) => value === 'fail',
  )
}

function qaStatusFor(qa: IpAssetQa): IpAsset['qaStatus'] {
  if (allQaPass(qa)) return 'pass'
  if (anyQaFail(qa)) return 'fail'
  return 'pending'
}

function emptyQa(notes = ''): IpAssetQa {
  return {
    anchor: 'pending',
    styleRules: 'pending',
    framing: 'pending',
    noText: 'pending',
    facts: 'pending',
    alpha: 'pending',
    notes,
  }
}

export class IpStudioStore {
  private state: IpStudioAppState = { ...INITIAL_STATE }
  private listeners = new Set<() => void>()
  private initPromise: Promise<void> | null = null
  private readonly main: MainStorePort
  /** 快速创建当前轮次的取消标记与原型任务 id */
  private quickCancelled = false
  private quickTaskId: string | null = null

  constructor(main: MainStorePort = mainStorePort) {
    this.main = main
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  getState = () => this.state

  private set(patch: Partial<IpStudioAppState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((cb) => cb())
  }

  private clearMessages() {
    this.set({ error: undefined, notice: undefined })
  }

  private fail(message: string) {
    this.set({ busy: null, error: message })
    this.main.log('error', message)
  }

  private succeed(message: string) {
    this.set({ busy: null, error: undefined, notice: message })
    this.main.log('success', message)
  }

  /* ---------------- 初始化 ---------------- */

  init() {
    this.initPromise ??= this.doInit()
    return this.initPromise
  }

  private async doInit() {
    if (this.main.isDemo()) {
      this.set({ loaded: true })
      return
    }
    try {
      const [rawProjects, legacyCharacters] = await Promise.all([loadIpProjects(), loadLegacyIpCharacters()])
      const projects = rawProjects
        .map(sanitizeProject)
        .filter((project): project is IpProject => !!project)
      const existingIds = new Set(projects.map((project) => project.id))
      /** 已迁移（或早已存在）的旧版条目，迁移结束后从旧库移除 */
      const migratedLegacyIds = new Set<string>()
      for (const character of legacyCharacters) {
        if (existingIds.has(character.id)) {
          migratedLegacyIds.add(character.id)
          continue
        }
        const anchor = createLegacyAnchor(character)
        if (!anchor) continue
        try {
          const facts = await computeImageFacts(anchor.blob)
          anchor.pixelSize = facts.pixelSize
          anchor.alpha.actual = facts.hasAlpha
          anchor.sha256 = facts.sha256
        } catch {
          // 旧设定表只用于组图参考；无法检测时保留 0 尺寸，交付校验会拒绝。
        }
        const project = createLegacyProject(character, anchor)
        projects.push(project)
        await saveIpProject(project)
        await saveIpAsset(anchor)
        migratedLegacyIds.add(character.id)
      }
      if (migratedLegacyIds.size > 0) {
        // 一次性迁移：旧库条目不清掉的话，删除 IP 后下次启动会把它重新迁移回来。
        await saveLegacyIpCharacters(
          legacyCharacters.filter((character) => !migratedLegacyIds.has(character.id)),
        )
      }
      const sorted = sortProjects(projects)
      const activeProjectId = sorted[0]?.id ?? null
      this.set({ loaded: true, projects: sorted, activeProjectId })
      if (activeProjectId) await this.loadProjectData(activeProjectId)
      await this.refreshGroupProfiles()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.set({ loaded: true })
      this.main.log('error', `IP 工坊加载失败：${message}（可刷新页面重试）`)
    }
  }

  private async loadProjectData(projectId: string) {
    const [photos, assets] = await Promise.all([loadIpPhotos(projectId), loadIpAssets(projectId)])
    this.set({ photos, assets })
  }

  getProject(projectId = this.state.activeProjectId): IpProject | undefined {
    return projectId ? this.state.projects.find((project) => project.id === projectId) : undefined
  }

  getActiveProject(): IpProject | undefined {
    return this.getProject()
  }

  getActiveSpec(): IpCharacterSpec | undefined {
    const project = this.getActiveProject()
    return project ? getActiveFrozenSpec(project) : undefined
  }

  getDraftSpec(): IpCharacterSpec | undefined {
    const project = this.getActiveProject()
    return project ? getCurrentDraft(project) : undefined
  }

  getCurrentRelease(): IpRelease | undefined {
    const project = this.getActiveProject()
    return project ? getCurrentRelease(project) : undefined
  }

  getAsset(assetId: string): IpAsset | undefined {
    return this.state.assets.find((asset) => asset.id === assetId)
  }

  getGroupProfile(id: string): GroupIpProfile | undefined {
    return this.state.groupProfiles.find((profile) => profile.id === id)
  }

  async refreshGroupProfiles() {
    const profiles: GroupIpProfile[] = []
    for (const project of this.state.projects) {
      if (project.status === 'archived') continue
      const spec = getActiveFrozenSpec(project)
      const anchorId = spec?.approvedAnchor.assetId
      if (!anchorId) continue
      const anchor =
        this.state.assets.find((asset) => asset.id === anchorId) ??
        (await getIpAsset(anchorId))
      if (!anchor?.blob) continue
      const profile = buildGroupProfile(project, [anchor])
      if (profile) profiles.push(profile)
    }
    // 内置模板不需要照片和冻结流程；直接作为可选的 IP 投影，
    // 有设定表时仍可当参考图，没有时 Prompt 用模板锁。
    for (const template of listIpTemplates()) {
      const fields = templateToIpFields(template)
      profiles.push({
        id: `tpl:${template.id}`,
        name: fields.name,
        brief: fields.brief,
        appearance: fields.appearance,
        outfit: fields.outfit,
        colors: fields.colors,
        personality: fields.personality,
        styleNote: fields.styleNote,
        anchorAssetId: '',
        specVersion: `template-v${template.version}`,
        styleId: 'legacy',
        templateId: template.id,
        updatedAt: template.updatedAt,
        legacy: false,
        verified: false,
      })
    }
    this.set({ groupProfiles: profiles })
  }

  async setActiveProject(projectId: string) {
    const project = this.getProject(projectId)
    if (!project) return
    this.clearMessages()
    this.set({ activeProjectId: projectId, photos: [], assets: [] })
    await this.loadProjectData(projectId)
  }

  /* ---------------- 项目 ---------------- */

  private uniqueCharacterId(name: string): string {
    const base = sanitizeAssetId(name || 'ip')
    const used = new Set(this.state.projects.map((project) => project.characterId))
    if (!used.has(base)) return base
    let index = 2
    while (used.has(`${base}-${index}`)) index += 1
    return `${base}-${index}`
  }

  async createProject(name: string, styleId: IpStyleId = 'IP-04'): Promise<string | null> {
    this.clearMessages()
    if (this.main.isDemo()) {
      this.fail('演示模式不支持创建 IP')
      return null
    }
    if (this.state.projects.length >= IP_MAX_PROJECTS) {
      this.fail(`IP 数量已达上限 ${IP_MAX_PROJECTS} 个`)
      return null
    }
    const trimmed = name.trim()
    if (!trimmed) {
      this.fail('先填写 IP 名称')
      return null
    }
    const characterId = this.uniqueCharacterId(trimmed)
    const projectId = `ip_${characterId}`
    const brief = createInputBrief({ characterId, name: trimmed, styleId })
    const draft = createDraftSpec({
      projectId,
      characterId,
      briefId: brief.briefId,
      styleId,
      versionLabel: 'd1',
    })
    const createdAt = Date.now()
    const project: IpProject = {
      id: projectId,
      characterId,
      name: trimmed,
      status: 'active',
      brief,
      specs: [draft],
      releases: [],
      currentDraftId: draft.id,
      createdAt,
      updatedAt: createdAt,
    }
    await saveIpProject(project)
    this.set({
      projects: sortProjects([project, ...this.state.projects]),
      activeProjectId: project.id,
      photos: [],
      assets: [],
      notice: `已创建 IP「${trimmed}」`,
    })
    await this.refreshGroupProfiles()
    return project.id
  }

  /* ---------------- 快速创建 ---------------- */

  private setQuick(patch: Partial<QuickIpState>) {
    this.set({ quick: { ...this.state.quick, ...patch } })
  }

  private failQuick(step: QuickIpStep, message: string) {
    this.setQuick({ running: false, step: null, error: message })
    this.main.log('error', `快速创建失败（${QUICK_IP_STEP_LABELS[step]}）：${message}`)
  }

  /**
   * 快速模式的前半段：建项目、确认授权、处理一张照片并写出 ready 简报。
   * 失败时保留已创建的项目，重试走 quickGenerate 即可。
   */
  async quickSetup(input: QuickIpInput): Promise<string | null> {
    if (this.main.isDemo()) {
      this.failQuick('create', '演示模式不支持快速创建 IP')
      return null
    }
    if (!input.consent) {
      this.failQuick('brief', '请先确认肖像授权')
      return null
    }
    if (!input.name.trim()) {
      this.failQuick('create', '先填写 IP 名称')
      return null
    }
    if (!this.main.getSettings().model.trim()) {
      this.failQuick('generate', '还没有配置主生图模型')
      return null
    }

    this.clearMessages()
    this.quickCancelled = false
    this.setQuick({
      running: true,
      step: 'create',
      error: undefined,
      projectId: undefined,
      setupComplete: false,
      done: false,
    })

    const projectId = await this.createProject(input.name, input.styleId ?? 'IP-04')
    if (!projectId) {
      this.failQuick('create', this.state.error ?? '创建 IP 项目失败')
      return null
    }

    this.setQuick({ step: 'brief' })
    const project = this.getActiveProject()
    if (!project) {
      this.failQuick('brief', '项目创建失败')
      return null
    }
    await this.saveBrief({
      ...project.brief,
      rights: {
        ...project.brief.rights,
        likenessConsent: 'confirmed',
        subjectAuthority: 'self',
        thirdPartyOrMinorConsent: 'not_applicable',
      },
    })

    this.setQuick({ step: 'photo' })
    await this.addPhotos([input.photo])
    if (this.state.error) {
      this.failQuick('photo', this.state.error)
      return null
    }
    const photo =
      this.state.photos.find((item) => item.role === 'primary_identity') ?? this.state.photos[0]
    if (!photo) {
      this.failQuick('photo', '照片处理失败，请重试')
      return null
    }
    // 快速模式跳过可选 AI 预检，上传后直接标记可用
    await this.updatePhoto(photo.id, {
      usable: 'usable',
      notes: '快速创建：上传后直接使用',
    })

    const latest = this.getActiveProject()
    if (!latest) {
      this.failQuick('brief', '项目读取失败')
      return null
    }
    await this.saveBrief({ ...latest.brief, status: 'ready' })

    this.setQuick({ running: false, step: null, projectId, setupComplete: true })
    return projectId
  }

  /** 快速模式的后半段：提交原型、等待完成、采用候选并冻结 v1 */
  async quickGenerate(projectId: string): Promise<boolean> {
    if (this.main.isDemo()) {
      this.failQuick('generate', '演示模式不支持生成原型')
      return false
    }
    if (!this.main.getSettings().model.trim()) {
      this.failQuick('generate', '还没有配置主生图模型')
      return false
    }
    if (this.state.activeProjectId !== projectId) {
      await this.setActiveProject(projectId)
    }
    if (!this.getActiveProject()) {
      this.failQuick('generate', '找不到该 IP 项目')
      return false
    }

    this.clearMessages()
    this.quickCancelled = false
    this.setQuick({ running: true, step: 'generate', error: undefined, projectId, done: false })

    const taskId = await this.submitPrototype()
    if (!taskId) {
      this.failQuick('generate', this.state.error ?? '提交原型任务失败')
      return false
    }
    this.quickTaskId = taskId
    const waited = await waitForTaskCompletion(this.main.getTask, taskId, {
      isCancelled: () => this.quickCancelled,
    })
    this.quickTaskId = null
    if (!waited.ok) {
      this.failQuick('generate', waited.error)
      return false
    }

    this.setQuick({ step: 'adopt' })
    const asset = await this.adoptPrototypeCandidate()
    if (!asset) {
      this.failQuick('adopt', this.state.error ?? '采用候选图失败')
      return false
    }

    this.setQuick({ step: 'freeze' })
    const frozenId = await this.approvePrototype({ allowUnverified: true })
    if (!frozenId) {
      this.failQuick('freeze', this.state.error ?? '冻结原型失败')
      return false
    }

    this.setQuick({ running: false, step: null, done: true, setupComplete: true })
    return true
  }

  /** 一键创建：setup + generate；resumeProjectId 用于失败后只重跑生成阶段 */
  async quickCreateIp(input: QuickIpInput & { resumeProjectId?: string }): Promise<string | null> {
    const resume =
      input.resumeProjectId && this.getProject(input.resumeProjectId)
        ? input.resumeProjectId
        : undefined
    const projectId = resume ?? (await this.quickSetup(input))
    if (!projectId) return null
    const ok = await this.quickGenerate(projectId)
    return ok ? projectId : null
  }

  cancelQuickCreate() {
    this.quickCancelled = true
    if (this.quickTaskId) {
      this.main.cancelTask(this.quickTaskId)
      this.quickTaskId = null
    }
    this.setQuick({ running: false, step: null, error: '已取消' })
    this.main.log('warn', '已取消快速创建 IP')
  }

  /** 重新打开快速创建表单时清掉上一轮结果 */
  resetQuickState() {
    if (this.state.quick.running) return
    this.set({ quick: { ...INITIAL_QUICK_IP_STATE }, error: undefined })
  }

  /** 导入旧版 IP 库 JSON：逐条迁移为 legacy 项目，不覆盖同 id 的新项目。 */
  async importLegacyLibrary(text: string): Promise<number> {
    this.clearMessages()
    if (this.main.isDemo()) {
      this.fail('演示模式不支持导入 IP')
      return 0
    }
    let characters
    try {
      characters = await importIpLibraryJson(text)
    } catch (err) {
      this.fail(`导入失败：${err instanceof Error ? err.message : String(err)}`)
      return 0
    }
    if (this.state.projects.length >= IP_MAX_PROJECTS) {
      this.fail(`IP 数量已达上限 ${IP_MAX_PROJECTS} 个`)
      return 0
    }
    const projects = [...this.state.projects]
    const existing = new Set(projects.map((project) => project.id))
    let imported = 0
    for (const character of characters) {
      if (projects.length >= IP_MAX_PROJECTS) break
      if (existing.has(character.id)) continue
      const anchor = createLegacyAnchor(character)
      if (!anchor) continue
      try {
        const facts = await computeImageFacts(anchor.blob)
        anchor.pixelSize = facts.pixelSize
        anchor.alpha.actual = facts.hasAlpha
        anchor.sha256 = facts.sha256
      } catch {
        // 旧设定表只用于组图参考；检测失败时保留 0 尺寸，交付校验会拒绝。
      }
      const project = createLegacyProject(character, anchor)
      await saveIpProject(project)
      await saveIpAsset(anchor)
      projects.push(project)
      existing.add(project.id)
      imported += 1
    }
    if (imported === 0) {
      this.fail('没有可导入的旧版 IP（可能已存在或文件为空）')
      return 0
    }
    this.set({ projects: sortProjects(projects), notice: `已导入 ${imported} 个旧版 IP` })
    await this.refreshGroupProfiles()
    return imported
  }

  private async persistProject(project: IpProject) {
    const updated = { ...project, updatedAt: Date.now() }
    await saveIpProject(updated)
    this.set({
      projects: sortProjects(
        this.state.projects.map((entry) => (entry.id === updated.id ? updated : entry)),
      ),
    })
  }

  async renameProject(name: string) {
    const project = this.getActiveProject()
    if (!project) return
    const trimmed = name.trim()
    if (!trimmed) return
    await this.persistProject({ ...project, name: trimmed })
  }

  async archiveProject(projectId = this.state.activeProjectId) {
    const project = projectId ? this.getProject(projectId) : undefined
    if (!project) return
    await this.persistProject({ ...project, status: project.status === 'archived' ? 'active' : 'archived' })
    await this.refreshGroupProfiles()
  }

  async deleteProject(projectId = this.state.activeProjectId) {
    if (!projectId) return
    const project = this.getProject(projectId)
    try {
      await deleteIpProject(projectId)
    } catch (err) {
      this.fail(`删除 IP 失败：${err instanceof Error ? err.message : String(err)}`)
      return
    }
    // 旧版 IP 的源条目可能还留在旧库；不清掉的话下次启动会重新迁移回来。
    if (project?.legacySourceId) await this.removeLegacySource(project.legacySourceId)
    const projects = this.state.projects.filter((item) => item.id !== projectId)
    const activeProjectId = this.state.activeProjectId === projectId ? projects[0]?.id ?? null : this.state.activeProjectId
    this.set({ projects, activeProjectId, photos: [], assets: [] })
    if (activeProjectId) await this.loadProjectData(activeProjectId)
    await this.refreshGroupProfiles()
    this.succeed('已删除 IP 及本机资产')
  }

  /** 从旧版 IP 库移除已迁移的条目；迁移后通常已清空，这里兜底历史数据。 */
  private async removeLegacySource(sourceId: string) {
    try {
      const characters = await loadLegacyIpCharacters()
      const remaining = characters.filter((character) => character.id !== sourceId)
      if (remaining.length !== characters.length) await saveLegacyIpCharacters(remaining)
    } catch {
      // 旧库清理失败不影响项目删除本身
    }
  }

  /* ---------------- 简报、风格、资产清单 ---------------- */

  async saveBrief(brief: IpInputBrief) {
    const project = this.getActiveProject()
    if (!project) return
    await this.persistProject({ ...project, brief })
  }

  async selectStyle(styleId: IpStyleId) {
    const project = this.getActiveProject()
    if (!project) return
    if (project.brief.style.id === styleId) return
    const brief: IpInputBrief = {
      ...project.brief,
      status: 'draft',
      style: { ...project.brief.style, id: styleId },
      rights: { ...project.brief.rights, styleReferenceMode: styleReferenceMode(styleId) },
    }
    const draft = getCurrentDraft(project)
    let specs = draft
      ? project.specs.map((spec) =>
          spec.id === draft.id
            ? {
                ...spec,
                visualLock: { ...spec.visualLock, styleId },
                updatedAt: Date.now(),
              }
            : spec,
        )
      : project.specs
    let currentDraftId = project.currentDraftId
    if (!draft) {
      const newDraft = createDraftSpec({
        projectId: project.id,
        characterId: project.characterId,
        briefId: brief.briefId,
        styleId,
        versionLabel: nextDraftVersion(project),
      })
      specs = [...project.specs, newDraft]
      currentDraftId = newDraft.id
    }
    await this.persistProject({ ...project, brief, specs, currentDraftId })
    this.succeed(`已选择 ${getIpStyle(styleId).displayName}`)
  }

  async addAssetRequest(request: IpAssetRequest) {
    const project = this.getActiveProject()
    if (!project) return
    const id = request.id.trim() || sanitizeAssetId(request.variation || request.assetForm)
    const brief: IpInputBrief = {
      ...project.brief,
      scope: {
        ...project.brief.scope,
        requestedAssets: [
          ...project.brief.scope.requestedAssets,
          {
            ...request,
            id,
            targetBackground:
              request.targetBackground ||
              (assetPrefersAlpha(request.assetForm) ? 'transparent' : 'solid'),
          },
        ],
      },
    }
    await this.persistProject({ ...project, brief })
  }

  async updateAssetRequest(requestId: string, patch: Partial<IpAssetRequest>) {
    const project = this.getActiveProject()
    if (!project) return
    const brief: IpInputBrief = {
      ...project.brief,
      scope: {
        ...project.brief.scope,
        requestedAssets: project.brief.scope.requestedAssets.map((request) =>
          request.id === requestId ? { ...request, ...patch } : request,
        ),
      },
    }
    await this.persistProject({ ...project, brief })
  }

  async removeAssetRequest(requestId: string) {
    const project = this.getActiveProject()
    if (!project) return
    const brief: IpInputBrief = {
      ...project.brief,
      scope: {
        ...project.brief.scope,
        requestedAssets: project.brief.scope.requestedAssets.filter((request) => request.id !== requestId),
      },
    }
    await this.persistProject({ ...project, brief })
  }

  async setPreviewSheet(value: boolean) {
    const project = this.getActiveProject()
    if (!project) return
    await this.persistProject({
      ...project,
      brief: { ...project.brief, scope: { ...project.brief.scope, previewSheet: value } },
    })
  }

  /* ---------------- 照片 ---------------- */

  async addPhotos(files: File[]) {
    const project = this.getActiveProject()
    if (!project) return
    if (this.main.isDemo()) {
      this.fail('演示模式不支持上传照片')
      return
    }
    if (project.brief.rights.likenessConsent !== 'confirmed') {
      this.fail('请先确认肖像授权，再接收或上传照片')
      return
    }
    const { accepted, rejected } = normalizeIpPhotoFiles(files, this.state.photos.length)
    if (accepted.length === 0) {
      this.fail(rejected.map((item) => `${item.name}：${item.reason}`).join('；'))
      return
    }
    const photos = [...this.state.photos]
    for (const file of accepted) {
      const hasPrimary = photos.some((photo) => photo.role === 'primary_identity')
      const photo = await prepareIpPhoto({
        file,
        projectId: project.id,
        role: hasPrimary ? 'optional_feature_check' : 'primary_identity',
      })
      await saveIpPhoto(photo)
      photos.push(photo)
    }
    if (this.state.activeProjectId !== project.id) return
    this.set({ photos, error: undefined, notice: `已添加 ${accepted.length} 张照片` })
    if (rejected.length > 0) {
      this.set({ error: rejected.map((item) => `${item.name}：${item.reason}`).join('；') })
    }
  }

  async removePhoto(photoId: string) {
    await deleteIpPhoto(photoId)
    let photos = this.state.photos.filter((photo) => photo.id !== photoId)
    if (!photos.some((photo) => photo.role === 'primary_identity') && photos.length > 0) {
      photos = assignPhotoRole(photos, photos[0].id, 'primary_identity')
      await Promise.all(photos.map((photo) => saveIpPhoto(photo)))
    }
    this.set({ photos })
  }

  async updatePhoto(photoId: string, patch: Partial<IpPhoto>) {
    const photo = this.state.photos.find((item) => item.id === photoId)
    if (!photo) return
    const next = { ...photo, ...patch, updatedAt: Date.now() }
    let photos = this.state.photos.map((item) => (item.id === photoId ? next : item))
    if (patch.role) photos = assignPhotoRole(photos, photoId, patch.role)
    await Promise.all(photos.map((item) => saveIpPhoto(item)))
    this.set({ photos })
  }

  async runPhotoPrecheck(): Promise<IpPhotoPrecheckResult | null> {
    const project = this.getActiveProject()
    if (!project) return null
    if (project.brief.rights.likenessConsent !== 'confirmed') {
      this.fail('请先确认肖像授权，再把照片传给视觉端点预检')
      return null
    }
    if (this.state.photos.length === 0) {
      this.fail('先上传至少一张身份照片')
      return null
    }
    this.clearMessages()
    this.set({ busy: 'precheck' })
    try {
      const result = await precheckIpPhotos({ photos: this.state.photos })
      const photos = this.state.photos.map((photo) => ({
        ...photo,
        usable: result.usable ? ('usable' as const) : ('pending' as const),
        notes: result.issues.length > 0 ? result.issues.join('；') : 'AI 预检通过',
        updatedAt: Date.now(),
      }))
      await Promise.all(photos.map((photo) => saveIpPhoto(photo)))
      if (this.state.activeProjectId !== project.id) return result
      this.set({ photos })
      this.succeed(result.usable ? '照片预检通过，可继续填写简报' : '照片预检发现问题，请按提示更换或补图')
      return result
    } catch (err) {
      this.fail(`照片预检失败：${err instanceof Error ? err.message : String(err)}`)
      return null
    }
  }

  async applyVisibleTraits(traits: Partial<IpIdentityLock>) {
    const project = this.getActiveProject()
    const draft = this.getDraftSpec()
    if (!project || !draft) return
    const specs = project.specs.map((spec) =>
      spec.id === draft.id
        ? { ...spec, identityLock: applyVisibleTraits(spec.identityLock, traits), updatedAt: Date.now() }
        : spec,
    )
    await this.persistProject({ ...project, specs })
    this.succeed('已把照片中的可见特征填入人物锁')
  }

  /* ---------------- 人物原型 ---------------- */

  async saveDraftSpec(spec: IpCharacterSpec) {
    const project = this.getActiveProject()
    if (!project || spec.kind !== 'draft') return
    const specs = project.specs.map((item) =>
      item.id === spec.id ? { ...spec, updatedAt: Date.now() } : item,
    )
    await this.persistProject({ ...project, specs })
  }

  async forkDraft(changeNote: string) {
    const project = this.getActiveProject()
    const frozen = this.getActiveSpec()
    if (!project || !frozen) return
    const draft = deriveDraftFromFrozen(project, frozen, changeNote)
    await this.persistProject({
      ...project,
      specs: [...project.specs, draft],
      currentDraftId: draft.id,
    })
    this.succeed(`已创建 ${draft.versionLabel} 草案；确认后冻结为新的 vN`)
  }

  async submitPrototype(): Promise<string | null> {
    const project = this.getActiveProject()
    const draft = this.getDraftSpec()
    if (!project || !draft) {
      this.fail('先创建 IP 并填写 d1 草案')
      return null
    }
    if (project.brief.style.id === 'legacy') {
      this.fail('旧版 IP 需要先补齐为完整 IP')
      return null
    }
    const styleId = project.brief.style.id
    const errors = buildPrototypeGate({
      project,
      photos: this.state.photos,
      spec: draft,
      hasImageModel: !!this.main.getSettings().model.trim(),
    })
    if (errors.length > 0) {
      this.fail(errors.join('；'))
      return null
    }
    const style = getIpStyle(styleId)
    const form = style.capabilities.defaultPrototype
    const background = style.defaults.background
    const prompt = buildPrototypePrompt({
      spec: draft,
      styleId,
      brief: project.brief,
      photos: this.state.photos.filter((photo) => photo.usable === 'usable'),
      form,
      background,
    })
    const refs = [...this.state.photos]
      .filter((photo) => photo.usable === 'usable')
      .sort((a, b) => (a.role === 'primary_identity' ? -1 : b.role === 'primary_identity' ? 1 : 0))
      .map((photo) => photo.blob)
    const result = this.main.submitTask(
      prompt,
      imageParams(assetTargetSize(form), form, background),
      1,
      refs,
      { origin: 'ip', ipId: project.id },
    )
    if (!result.ok || !result.taskId) {
      this.fail(result.error ?? '提交原型任务失败')
      return null
    }
    const specs = project.specs.map((spec) =>
      spec.id === draft.id
        ? {
            ...spec,
            candidateTaskId: result.taskId,
            candidateImageIds: [],
            generationBaseline: {
              ...spec.generationBaseline,
              identityRefs: this.state.photos.map((photo) => photo.id),
              styleRefs: [],
              referenceMode: 'text_spec_only' as const,
              prompt,
              negativePrompt: buildNegativePrompt(styleId),
              aspectRatio: style.defaults.aspectRatio,
            },
            updatedAt: Date.now(),
          }
        : spec,
    )
    await this.persistProject({ ...project, specs })
    this.succeed(`已提交原型 ${draft.versionLabel} 生成，完成后采用候选图`)
    return result.taskId
  }

  async adoptPrototypeCandidate(): Promise<IpAsset | null> {
    const project = this.getActiveProject()
    const draft = this.getDraftSpec()
    if (!project || !draft?.candidateTaskId) {
      this.fail('还没有可采用的候选图')
      return null
    }
    const task = this.main.getTask(draft.candidateTaskId)
    if (!taskDone(task)) {
      this.fail('原型任务还没有完成')
      return null
    }
    const imageId =
      task?.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ?? task?.imageIds[0]
    if (!imageId) {
      this.fail('原型任务没有返回图片')
      return null
    }
    const full = await this.main.getFullImage(imageId)
    if (!full?.blob) {
      this.fail('读取原型图片失败')
      return null
    }
    let facts
    try {
      facts = await computeImageFacts(full.blob)
    } catch (err) {
      this.fail(`检测原型图片失败：${err instanceof Error ? err.message : String(err)}`)
      return null
    }
    const style = getIpStyle(project.brief.style.id as IpStyleId)
    const form = style.capabilities.defaultPrototype
    const assetId = uniqueAssetId(project, 'prototype')
    const releaseLabel = 'r1'
    const asset: IpAsset = {
      id: assetId,
      projectId: project.id,
      characterId: project.characterId,
      specVersion: draft.versionLabel,
      release: releaseLabel,
      role: 'source_asset',
      file: `assets/${assetFileName(assetId, draft.versionLabel, releaseLabel)}`,
      assetForm: form,
      variation: 'neutral',
      background: style.defaults.background,
      format: 'png',
      pixelSize: facts.pixelSize,
      alpha: { required: false, actual: facts.hasAlpha },
      qaStatus: 'pending',
      qa: { ...emptyQa('原型候选，等待 QA 确认'), facts: facts.format === 'PNG' ? 'pass' : 'fail' },
      sha256: facts.sha256,
      blob: full.blob,
      thumb: full.thumbBlob ?? full.blob,
      prompt: draft.generationBaseline.prompt,
      negativePrompt: draft.generationBaseline.negativePrompt,
      sourceSpec: draft.versionLabel,
      taskId: draft.candidateTaskId,
      attempt: 1,
      retryCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    await saveIpAsset(asset)
    const specs = project.specs.map((spec) =>
      spec.id === draft.id
        ? {
            ...spec,
            candidateAssetId: asset.id,
            candidateTaskId: undefined,
            updatedAt: Date.now(),
          }
        : spec,
    )
    await this.persistProject({ ...project, specs })
    if (this.state.activeProjectId === project.id) this.set({ assets: [...this.state.assets, asset] })
    this.succeed('已采用原型候选图，请逐项 QA 后确认冻结 v1')
    return asset
  }

  async approvePrototype(options: { allowUnverified?: boolean } = {}): Promise<string | null> {
    const project = this.getActiveProject()
    const draft = this.getDraftSpec()
    if (!project || !draft) {
      this.fail('没有可冻结的 dN 草案')
      return null
    }
    if (project.brief.rights.likenessConsent !== 'confirmed') {
      this.fail('肖像授权未确认，不能冻结原型')
      return null
    }
    const candidate = draft.candidateAssetId ? this.getAsset(draft.candidateAssetId) : undefined
    if (!candidate) {
      this.fail('先采用一张原型候选图')
      return null
    }
    const allowUnverified = options.allowUnverified === true
    const unverified = candidate.qaStatus !== 'pass'
    if (unverified && !allowUnverified) {
      this.fail('原型候选还没有通过全部 QA')
      return null
    }
    const versionLabel = nextFrozenVersion(project)
    const existingRelease = project.releases.find((release) => release.specVersion === versionLabel)
    const releaseLabel = existingRelease?.release ?? nextReleaseVersion(project)
    const anchorId = uniqueAssetId(project, 'prototype')
    const file = `assets/${assetFileName(anchorId, versionLabel, releaseLabel)}`
    const anchor: IpAsset = {
      ...candidate,
      id: anchorId,
      specVersion: versionLabel,
      release: releaseLabel,
      file,
      role: 'source_asset',
      qaStatus: unverified ? candidate.qaStatus : 'pass',
      sourceSpec: versionLabel,
      taskId: undefined,
      notes: unverified ? 'approved_anchor · 快速创建未质检' : 'approved_anchor',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    // 快速创建不伪造 QA：保留未质检状态，并在版本里记录来源
    const draftForFreeze = unverified
      ? {
          ...draft,
          derivedFrom: { ...draft.derivedFrom, changeNote: '快速创建，未逐项质检' },
        }
      : draft
    const frozen = freezeDraft(project, draftForFreeze, anchor)
    const release =
      existingRelease ?? createRelease({ ...project, releases: project.releases }, frozen)
    release.assetIds = Array.from(new Set([...release.assetIds, anchor.id]))
    release.updatedAt = Date.now()
    const releases = existingRelease
      ? project.releases.map((item) => (item.id === release.id ? release : item))
      : [...project.releases, { ...release, specVersion: frozen.versionLabel }]
    await saveIpAsset(anchor)
    await this.persistProject({
      ...project,
      status: project.status === 'legacy' ? 'active' : project.status,
      specs: [...project.specs, frozen],
      releases,
      activeSpecId: frozen.id,
      currentDraftId: undefined,
      currentReleaseId: release.id,
    })
    // anchor 可能复用候选资产的 id，先替换同 id 记录，避免内存里出现两份
    this.set({
      assets:
        this.state.activeProjectId === project.id
          ? [...this.state.assets.filter((item) => item.id !== anchor.id), anchor]
          : this.state.assets,
    })
    await this.refreshGroupProfiles()
    this.succeed(`已冻结 ${frozen.versionLabel}，approved_anchor 指向 ${anchor.file}`)
    return frozen.id
  }

  async setCandidateQa(assetId: string, qa: IpAssetQa) {
    await this.setAssetQa(assetId, qa)
  }

  /* ---------------- 资产 ---------------- */

  private activeRelease(project: IpProject, spec: IpCharacterSpec): IpRelease {
    const current = getCurrentRelease(project)
    if (current && current.specVersion === spec.versionLabel && current.status === 'draft') return current
    const release = createRelease(project, spec)
    project.releases.push(release)
    project.currentReleaseId = release.id
    return release
  }

  async submitAsset(requestId: string, conditionalConfirmed = false): Promise<string | null> {
    const project = this.getActiveProject()
    const spec = this.getActiveSpec()
    if (!project || !spec) {
      this.fail('先冻结一个 vN 原型，再扩展资产')
      return null
    }
    const request = project.brief.scope.requestedAssets.find((item) => item.id === requestId)
    if (!request) {
      this.fail('资产请求不存在')
      return null
    }
    const anchor = spec.approvedAnchor.assetId ? this.getAsset(spec.approvedAnchor.assetId) : undefined
    const styleId = project.brief.style.id
    if (styleId === 'legacy') {
      this.fail('旧版 IP 需要先补齐为完整 IP')
      return null
    }
    const errors = buildAssetGate({
      project,
      spec,
      request,
      conditionalConfirmed,
      hasImageModel: !!this.main.getSettings().model.trim(),
      anchorBlob: anchor?.blob,
    })
    if (errors.length > 0) {
      this.fail(errors.join('；'))
      return null
    }
    const background =
      request.targetBackground || (assetPrefersAlpha(request.assetForm) ? 'transparent' : 'solid')
    const prompt = buildAssetPrompt({ spec, styleId, request, background })
    const result = this.main.submitTask(
      prompt,
      imageParams(assetTargetSize(request.assetForm), request.assetForm, background),
      1,
      anchor?.blob ? [anchor.blob] : undefined,
      { origin: 'ip', ipId: project.id },
    )
    if (!result.ok || !result.taskId) {
      this.fail(result.error ?? '提交资产任务失败')
      return null
    }
    const brief: IpInputBrief = {
      ...project.brief,
      scope: {
        ...project.brief.scope,
        requestedAssets: project.brief.scope.requestedAssets.map((item) =>
          item.id === requestId
            ? { ...item, taskId: result.taskId, attempt: (item.attempt ?? 0) + 1 }
            : item,
        ),
      },
    }
    await this.persistProject({ ...project, brief })
    this.succeed(`已提交「${request.variation || request.assetForm}」生成`)
    return result.taskId
  }

  async adoptAssetCandidate(requestId: string): Promise<IpAsset | null> {
    const project = this.getActiveProject()
    const spec = this.getActiveSpec()
    if (!project || !spec) {
      this.fail('没有已冻结的 vN')
      return null
    }
    const request = project.brief.scope.requestedAssets.find((item) => item.id === requestId)
    if (!request?.taskId) {
      this.fail('没有待采用的资产候选')
      return null
    }
    const task = this.main.getTask(request.taskId)
    if (!taskDone(task)) {
      this.fail('资产任务还没有完成')
      return null
    }
    const imageId =
      task?.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ?? task?.imageIds[0]
    if (!imageId) {
      this.fail('资产任务没有返回图片')
      return null
    }
    const full = await this.main.getFullImage(imageId)
    if (!full?.blob) {
      this.fail('读取资产图片失败')
      return null
    }
    let facts
    try {
      facts = await computeImageFacts(full.blob)
    } catch (err) {
      this.fail(`检测资产图片失败：${err instanceof Error ? err.message : String(err)}`)
      return null
    }
    const release = this.activeRelease(project, spec)
    const attempt = request.attempt ?? 1
    const assetId = uniqueAssetId(project, attempt > 1 ? `${request.id}-a${attempt}` : request.id)
    const requiredAlpha = assetRequiresAlpha(request.assetForm)
    const alphaOk = !requiredAlpha || facts.hasAlpha
    const asset: IpAsset = {
      id: assetId,
      projectId: project.id,
      characterId: project.characterId,
      specVersion: spec.versionLabel,
      release: release.release,
      role: 'source_asset',
      file: `assets/${assetFileName(assetId, spec.versionLabel, release.release)}`,
      assetForm: request.assetForm,
      variation: request.variation,
      mutableField: request.mutableField,
      background: request.targetBackground || (requiredAlpha ? 'transparent' : 'solid'),
      format: 'png',
      pixelSize: facts.pixelSize,
      alpha: { required: requiredAlpha, actual: facts.hasAlpha },
      qaStatus: alphaOk ? 'pending' : 'rework',
      qa: {
        ...emptyQa(alphaOk ? '等待逐项 QA' : '要求透明背景，但实际没有透明像素'),
        facts: facts.format === 'PNG' ? 'pass' : 'fail',
        alpha: alphaOk ? 'pending' : 'fail',
      },
      sha256: facts.sha256,
      blob: full.blob,
      thumb: full.thumbBlob ?? full.blob,
      prompt: buildAssetPrompt({
        spec,
        styleId: project.brief.style.id as IpStyleId,
        request,
        background: request.targetBackground || (requiredAlpha ? 'transparent' : 'solid'),
      }),
      negativePrompt: buildNegativePrompt(project.brief.style.id as IpStyleId),
      sourceSpec: spec.versionLabel,
      taskId: request.taskId,
      requestId: request.id,
      attempt,
      retryCount: attempt - 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    // 旧尝试保留为历史，但不进入当前 release 的可用资产。
    const previous = this.state.assets.filter((item) => item.requestId === request.id && item.id !== asset.id)
    for (const item of previous) {
      const superseded = { ...item, qaStatus: 'rework' as const, supersededBy: asset.id, updatedAt: Date.now() }
      await saveIpAsset(superseded)
    }
    release.assetIds = [...release.assetIds.filter((id) => !previous.some((item) => item.id === id)), asset.id]
    release.updatedAt = Date.now()
    const releaseStatus = releaseStatusFromAssets([...this.state.assets, asset], release)
    release.status = releaseStatus
    const releases = project.releases.map((item) => (item.id === release.id ? release : item))
    const brief: IpInputBrief = {
      ...project.brief,
      scope: {
        ...project.brief.scope,
        requestedAssets: project.brief.scope.requestedAssets.map((item) =>
          item.id === requestId ? { ...item, taskId: undefined } : item,
        ),
      },
    }
    const supersededAssets: IpAsset[] = previous.map((item) => ({
      ...item,
      qaStatus: 'rework',
      supersededBy: asset.id,
      updatedAt: Date.now(),
    }))
    const remainingAssets = this.state.assets.filter((item) => !previous.some((old) => old.id === item.id))
    await saveIpAsset(asset)
    await this.persistProject({ ...project, brief, releases })
    if (this.state.activeProjectId === project.id) {
      this.set({ assets: [...supersededAssets, asset, ...remainingAssets] })
    }
    this.succeed(`已采用资产「${request.variation || request.assetForm}」，请逐项 QA`)
    return asset
  }

  async setAssetQa(assetId: string, qa: IpAssetQa) {
    const project = this.getActiveProject()
    if (!project) return
    const asset = this.getAsset(assetId)
    if (!asset) return
    const qaStatus = qaStatusFor(qa)
    const updated: IpAsset = { ...asset, qa, qaStatus, updatedAt: Date.now() }
    const assets = this.state.assets.map((item) => (item.id === assetId ? updated : item))
    const releases = project.releases.map((release) => {
      if (!release.assetIds.includes(assetId)) return release
      return {
        ...release,
        status: releaseStatusFromAssets(assets, release),
        updatedAt: Date.now(),
      }
    })
    await saveIpAsset(updated)
    await this.persistProject({ ...project, releases })
    this.set({ assets })
    // 补质检会改变投影里的 verified 徽标
    await this.refreshGroupProfiles()
  }

  async regenerateAsset(assetId: string, failedItem: string): Promise<string | null> {
    const project = this.getActiveProject()
    const spec = this.getActiveSpec()
    const asset = this.getAsset(assetId)
    if (!project || !spec || !asset) return null
    if (asset.retryCount >= IP_MAX_RETRIES) {
      this.fail(`这个资产已重做 ${IP_MAX_RETRIES} 次，停止继续重生成`)
      return null
    }
    if (!failedItem.trim()) {
      this.fail('填写本轮要修复的失败项，重做只改这一项')
      return null
    }
    const anchor = spec.approvedAnchor.assetId ? this.getAsset(spec.approvedAnchor.assetId) : undefined
    if (!anchor?.blob) {
      this.fail('approved_anchor 丢失，不能重做资产')
      return null
    }
    const prompt = `${asset.prompt}\n\n本轮只修改失败项：${failedItem.trim()}。不要同时改变其他身份锁或画风。`
    const result = this.main.submitTask(
      prompt,
      imageParams(asset.pixelSize, asset.assetForm as IpAssetFormLike, asset.background),
      1,
      [anchor.blob],
      { origin: 'ip', ipId: project.id },
    )
    if (!result.ok || !result.taskId) {
      this.fail(result.error ?? '提交重做任务失败')
      return null
    }
    const updated: IpAsset = { ...asset, retryTaskId: result.taskId, retryCount: asset.retryCount + 1, updatedAt: Date.now() }
    await saveIpAsset(updated)
    const release = project.releases.find((item) => item.assetIds.includes(assetId))
    if (release) {
      const releases = project.releases.map((item) =>
        item.id === release.id
          ? {
              ...item,
              acceptance: {
                ...item.acceptance,
                fixes: [
                  ...item.acceptance.fixes,
                  {
                    assetId,
                    failedItem: failedItem.trim(),
                    allowedChange: failedItem.trim(),
                    retryCount: updated.retryCount,
                    result: 'pending' as const,
                  },
                ],
                updatedAt: Date.now(),
              },
              updatedAt: Date.now(),
            }
          : item,
      )
      await this.persistProject({ ...project, releases })
    }
    if (this.state.activeProjectId === project.id) {
      this.set({ assets: this.state.assets.map((item) => (item.id === assetId ? updated : item)) })
    }
    this.succeed('已提交定向重做')
    return result.taskId
  }

  async adoptRetry(assetId: string): Promise<IpAsset | null> {
    const project = this.getActiveProject()
    const spec = this.getActiveSpec()
    const old = this.getAsset(assetId)
    if (!project || !spec || !old?.retryTaskId) {
      this.fail('没有待采用的重做候选')
      return null
    }
    const task = this.main.getTask(old.retryTaskId)
    if (!taskDone(task)) {
      this.fail('重做任务还没有完成')
      return null
    }
    const imageId =
      task?.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ?? task?.imageIds[0]
    if (!imageId) {
      this.fail('重做任务没有返回图片')
      return null
    }
    const full = await this.main.getFullImage(imageId)
    if (!full?.blob) {
      this.fail('读取重做图片失败')
      return null
    }
    let facts
    try {
      facts = await computeImageFacts(full.blob)
    } catch (err) {
      this.fail(`检测重做图片失败：${err instanceof Error ? err.message : String(err)}`)
      return null
    }
    const release = project.releases.find((item) => item.release === old.release) ?? this.activeRelease(project, spec)
    const attempt = old.attempt + 1
    const assetIdNew = uniqueAssetId(project, `${old.id}-a${attempt}`)
    const requiredAlpha = old.alpha.required
    const alphaOk = !requiredAlpha || facts.hasAlpha
    const asset: IpAsset = {
      ...old,
      id: assetIdNew,
      release: release.release,
      file: `assets/${assetFileName(assetIdNew, spec.versionLabel, release.release)}`,
      pixelSize: facts.pixelSize,
      alpha: { required: requiredAlpha, actual: facts.hasAlpha },
      qaStatus: alphaOk ? 'pending' : 'rework',
      qa: {
        ...emptyQa(alphaOk ? '重做候选，等待重新 QA' : '要求透明背景，但实际没有透明像素'),
        facts: facts.format === 'PNG' ? 'pass' : 'fail',
        alpha: alphaOk ? 'pending' : 'fail',
      },
      sha256: facts.sha256,
      blob: full.blob,
      thumb: full.thumbBlob ?? full.blob,
      taskId: old.retryTaskId,
      retryTaskId: undefined,
      attempt,
      retryCount: old.retryCount,
      supersededBy: undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const superseded: IpAsset = { ...old, qaStatus: 'rework', supersededBy: asset.id, retryTaskId: undefined, updatedAt: Date.now() }
    release.assetIds = [...release.assetIds.filter((id) => id !== old.id), asset.id]
    release.updatedAt = Date.now()
    const allAssets = this.state.assets.map((item) => (item.id === old.id ? superseded : item)).concat(asset)
    release.status = releaseStatusFromAssets(allAssets, release)
    const releases = project.releases.map((item) => (item.id === release.id ? release : item))
    await saveIpAsset(superseded)
    await saveIpAsset(asset)
    await this.persistProject({ ...project, releases })
    if (this.state.activeProjectId === project.id) this.set({ assets: allAssets })
    this.succeed('已采用重做候选，请重新 QA')
    return asset
  }

  async deleteAsset(assetId: string) {
    const project = this.getActiveProject()
    if (!project) return
    const asset = this.getAsset(assetId)
    if (!asset) return
    await deleteIpAsset(assetId)
    const assets = this.state.assets.filter((item) => item.id !== assetId)
    const releases = project.releases.map((release) => ({
      ...release,
      assetIds: release.assetIds.filter((id) => id !== assetId),
      previewAssetId: release.previewAssetId === assetId ? undefined : release.previewAssetId,
      status: releaseStatusFromAssets(assets, { ...release, assetIds: release.assetIds.filter((id) => id !== assetId) }),
    }))
    await this.persistProject({ ...project, releases })
    this.set({ assets })
  }

  async buildPreviewSheet(releaseId?: string): Promise<IpAsset | null> {
    const project = this.getActiveProject()
    const spec = this.getActiveSpec()
    if (!project || !spec) return null
    const release = releaseId
      ? project.releases.find((item) => item.id === releaseId)
      : this.getCurrentRelease()
    if (!release) {
      this.fail('没有可发布的结果')
      return null
    }
    const sourceAssets = this.state.assets.filter(
      (asset) => release.assetIds.includes(asset.id) && asset.role === 'source_asset',
    )
    if (sourceAssets.length === 0) {
      this.fail('没有源资产，不能生成预览拼图')
      return null
    }
    if (sourceAssets.some((asset) => asset.qaStatus !== 'pass')) {
      this.fail('所有独立资产 QA 通过后，才能生成预览拼图')
      return null
    }
    try {
      const composite = await composePreviewSheet(sourceAssets)
      const facts = await computeImageFacts(composite.blob)
      const assetId = uniqueAssetId(project, 'preview-sheet')
      const preview: IpAsset = {
        id: assetId,
        projectId: project.id,
        characterId: project.characterId,
        specVersion: spec.versionLabel,
        release: release.release,
        role: 'preview',
        file: `previews/${assetFileName(assetId, spec.versionLabel, release.release)}`,
        assetForm: 'preview_sheet',
        variation: 'preview',
        background: 'white',
        format: 'png',
        pixelSize: facts.pixelSize,
        alpha: { required: false, actual: facts.hasAlpha },
        qaStatus: 'pass',
        qa: {
          anchor: 'pass',
          styleRules: 'pass',
          framing: 'pass',
          noText: 'pass',
          facts: 'pass',
          alpha: 'pass',
          notes: '仅由 QA 通过的源资产拼成，review_only',
        },
        sha256: facts.sha256,
        blob: composite.blob,
        thumb: composite.thumb,
        prompt: 'preview_sheet: qa_passed_source_assets_only',
        negativePrompt: '',
        sourceSpec: spec.versionLabel,
        attempt: 1,
        retryCount: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }
      release.previewAssetId = preview.id
      if (!release.assetIds.includes(preview.id)) release.assetIds.push(preview.id)
      release.status = releaseStatusFromAssets([...this.state.assets, preview], release)
      release.updatedAt = Date.now()
      const releases = project.releases.map((item) => (item.id === release.id ? release : item))
      await saveIpAsset(preview)
      await this.persistProject({ ...project, releases })
      if (this.state.activeProjectId === project.id) this.set({ assets: [...this.state.assets, preview] })
      this.succeed('已生成预览拼图（仅用于查看）')
      return preview
    } catch (err) {
      this.fail(`生成预览拼图失败：${err instanceof Error ? err.message : String(err)}`)
      return null
    }
  }

  /* ---------------- 发布与验收 ---------------- */

  async markReleaseQaPassed(releaseId?: string): Promise<IpValidationResult | null> {
    const project = this.getActiveProject()
    const spec = this.getActiveSpec()
    if (!project || !spec) return null
    const release = releaseId
      ? project.releases.find((item) => item.id === releaseId)
      : this.getCurrentRelease()
    if (!release) return null
    const status = releaseStatusFromAssets(this.state.assets, release)
    const acceptance = buildAcceptanceRecord({
      project,
      spec,
      release,
      photos: this.state.photos,
      assets: this.state.assets,
    })
    const gatesPass = Object.values(acceptance.gates).every((value) => value === 'pass')
    const publishable = status === 'qa_passed' && gatesPass
    const nextStatus: IpRelease['status'] =
      release.status === 'accepted' && publishable ? 'accepted' : publishable ? 'qa_passed' : 'draft'
    const next: IpRelease = {
      ...release,
      status: nextStatus,
      acceptance: { ...acceptance, aiStatus: publishable ? 'pass' : acceptance.aiStatus },
      updatedAt: Date.now(),
    }
    const releases = project.releases.map((item) => (item.id === release.id ? next : item))
    await this.persistProject({ ...project, releases })
    this.set({
      notice: publishable
        ? '资产 QA 和发布前门槛均已通过，可以发布校验'
        : !gatesPass
          ? '发布前门槛未全部通过：检查肖像授权、照片可用性和角色版本'
          : '仍有资产未通过 QA',
    })
    return this.validateRelease(release.id, true)
  }

  validateRelease(releaseId?: string, ready = true): IpValidationResult | null {
    const project = this.getActiveProject()
    if (!project) return null
    const release = releaseId
      ? project.releases.find((item) => item.id === releaseId)
      : this.getCurrentRelease()
    if (!release) return null
    const spec = getSpecByLabel(project, release.specVersion)
    if (!spec) return null
    const manifest = buildManifest({ project, spec, release, assets: this.state.assets })
    const files: Record<string, { exists: boolean; format?: string; pixelSize?: [number, number]; hasAlpha?: boolean; sha256?: string }> = {}
    for (const asset of this.state.assets.filter((item) => release.assetIds.includes(item.id))) {
      files[asset.file] = {
        exists: !!asset.blob,
        format: 'PNG',
        pixelSize: asset.pixelSize,
        hasAlpha: asset.alpha.actual,
        sha256: asset.sha256,
      }
    }
    return validateIpDelivery({
      manifest,
      ready,
      files,
      characterSpecExists: spec.kind === 'frozen',
      acceptanceQaExists: true,
    })
  }

  async acceptRelease(releaseId?: string): Promise<boolean> {
    const project = this.getActiveProject()
    if (!project) return false
    const release = releaseId
      ? project.releases.find((item) => item.id === releaseId)
      : this.getCurrentRelease()
    if (!release) return false
    const spec = getSpecByLabel(project, release.specVersion)
    if (!spec) {
      this.fail('发布缺少对应的 character-spec-vN')
      return false
    }
    const acceptance = buildAcceptanceRecord({
      project,
      spec,
      release,
      photos: this.state.photos,
      assets: this.state.assets,
    })
    const gatesPass = Object.values(acceptance.gates).every((value) => value === 'pass')
    if (!gatesPass) {
      this.fail('发布前门槛未全部通过：检查肖像授权、照片可用性和角色版本')
      return false
    }
    const result = this.validateRelease(release.id, true)
    if (!result || result.errors.length > 0) {
      this.fail(result ? result.errors.join('；') : '发布校验失败')
      return false
    }
    const next: IpRelease = {
      ...release,
      status: 'accepted',
      acceptance: {
        ...acceptance,
        userStatus: 'accepted',
        aiStatus: 'pass',
        updatedAt: Date.now(),
      },
      updatedAt: Date.now(),
    }
    const releases = project.releases.map((item) => (item.id === release.id ? next : item))
    await this.persistProject({ ...project, releases })
    this.succeed(`${release.release} 已标记为 accepted`)
    return true
  }

  async updateReleaseAcceptance(releaseId: string, patch: Partial<IpRelease['acceptance']>) {
    const project = this.getActiveProject()
    if (!project) return
    const releases = project.releases.map((release) =>
      release.id === releaseId
        ? {
            ...release,
            acceptance: { ...release.acceptance, ...patch, release: release.release, updatedAt: Date.now() },
            updatedAt: Date.now(),
          }
        : release,
    )
    await this.persistProject({ ...project, releases })
  }

  async exportRelease(releaseId?: string, includePrivateBrief = false): Promise<IpDeliveryZipResult | null> {
    const project = this.getActiveProject()
    if (!project) return null
    const release = releaseId
      ? project.releases.find((item) => item.id === releaseId)
      : this.getCurrentRelease()
    if (!release) return null
    const spec = getSpecByLabel(project, release.specVersion)
    if (!spec) return null
    return buildDeliveryZip({
      project,
      spec,
      release,
      assets: this.state.assets,
      photos: this.state.photos,
      includePrivateBrief,
    })
  }

  async rollbackToSpec(specId: string) {
    const project = this.getActiveProject()
    if (!project) return
    const spec = project.specs.find((item) => item.id === specId)
    if (!spec || spec.kind !== 'frozen') return
    const releasesForSpec = project.releases.filter((release) => release.specVersion === spec.versionLabel)
    const release = releasesForSpec[releasesForSpec.length - 1]
    await this.persistProject({
      ...project,
      activeSpecId: spec.id,
      currentDraftId: undefined,
      currentReleaseId: release?.id,
    })
    await this.refreshGroupProfiles()
    this.succeed(`已切换到 ${spec.versionLabel}`)
  }

  async rollbackToRelease(releaseId: string) {
    const project = this.getActiveProject()
    if (!project) return
    const release = project.releases.find((item) => item.id === releaseId)
    if (!release) return
    const spec = getSpecByLabel(project, release.specVersion)
    await this.persistProject({
      ...project,
      currentReleaseId: release.id,
      ...(spec ? { activeSpecId: spec.id } : {}),
    })
    this.succeed(`已切换到 ${release.release}`)
  }

  async updateReleaseStatus(releaseId: string, status: IpRelease['status']) {
    const project = this.getActiveProject()
    if (!project) return
    const releases = project.releases.map((release) =>
      release.id === releaseId ? { ...release, status, updatedAt: Date.now() } : release,
    )
    await this.persistProject({ ...project, releases })
  }
}

export const ipStudioStore = new IpStudioStore()

export function useIpStudioStore(): IpStudioAppState {
  return useSyncExternalStore(
    ipStudioStore.subscribe,
    ipStudioStore.getState,
    ipStudioStore.getState,
  )
}

export function useIpStudioSelector<T>(
  selector: (state: IpStudioAppState) => T,
  equality?: (previous: T, next: T) => boolean,
): T {
  return useExternalStoreSelector(
    { subscribe: ipStudioStore.subscribe, getState: ipStudioStore.getState },
    selector,
    equality,
  )
}
