/**
 * 正文配图项目的纯函数：创建、恢复清洗、段落定位、状态派生。
 * 不碰 Store / IndexedDB，方便单测和备份恢复共用。
 */
import { uid } from '../image-utils'
import { isIpTemplateId } from '../ip-template'
import { XIAOHEI_STRUCTURE_NAMES, type XiaoheiStructureName } from './xiaohei'
import type {
  AdhdCard,
  AdhdDeck,
  ClassicComic,
  ComicCell,
  ComicPage,
  IllustrationIpSnapshot,
  IllustrationProject,
  IllustrationPublish,
  IllustrationQa,
  IllustrationQaFix,
  IllustrationQaIssue,
  IllustrationShot,
  IllustrationSource,
  TaskRecord,
} from '../types'

export type ShotTaskStatus = 'planned' | 'running' | 'done' | 'failed' | 'cancelled' | 'missing'

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function list(value: unknown, max: number): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[/|｜、\n]/)
      : []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (!text || out.includes(text)) continue
    out.push(text)
    if (out.length >= max) break
  }
  return out
}

export function defaultIpSnapshot(): IllustrationIpSnapshot {
  return {
    mode: 'xiaohei',
    name: '小黑',
    brief: '正在认真参与系统运转的荒诞工作者',
    appearance: '黑色实心小怪物，白色圆点眼睛，细腿，轮廓略微不规则',
    outfit: '无',
    colors: '黑色主体，白点眼',
    personality: '认真、呆、冷静、冷幽默，不卖萌',
  }
}

export function createEmptyProject(now = Date.now()): IllustrationProject {
  return {
    id: uid('ilp_'),
    title: '未命名配图',
    article: '',
    articleUpdatedAt: now,
    shots: [],
    ip: defaultIpSnapshot(),
    useIpReference: true,
    autoQa: true,
    template: 'single-caption-v1',
    createdAt: now,
    updatedAt: now,
  }
}

function sanitizeQaFix(raw: unknown): IllustrationQaFix | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const type = obj.type
  if (
    type !== 'edit-remove-title' &&
    type !== 'edit-strengthen-character' &&
    type !== 'regenerate' &&
    type !== 'none'
  ) {
    return undefined
  }
  return { type, instruction: pick(obj.instruction) }
}

function sanitizeQaIssue(raw: unknown): IllustrationQaIssue | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const code = obj.code === 'must-pass' || obj.code === 'failure-signal' ? obj.code : 'other'
  const severity = obj.severity === 'blocker' || obj.severity === 'warn' ? obj.severity : 'info'
  const item = pick(obj.item)
  const message = pick(obj.message)
  if (!item && !message) return undefined
  return {
    code,
    item: item || message,
    severity,
    message: message || item,
    evidence: pick(obj.evidence) || undefined,
  }
}

export function sanitizeQa(raw: unknown): IllustrationQa | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const verdict =
    obj.verdict === 'pass' || obj.verdict === 'warn' || obj.verdict === 'fail'
      ? obj.verdict
      : undefined
  if (!verdict) return undefined
  const issues = Array.isArray(obj.issues)
    ? obj.issues.map(sanitizeQaIssue).filter((item): item is IllustrationQaIssue => !!item).slice(0, 20)
    : []
  return {
    verdict,
    issues,
    fix: sanitizeQaFix(obj.fix),
    checkedAt: typeof obj.checkedAt === 'number' ? obj.checkedAt : Date.now(),
    model: pick(obj.model),
    imageKey: pick(obj.imageKey),
  }
}

export function sanitizeShot(raw: unknown): IllustrationShot | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const structure = pick(obj.structure) as XiaoheiStructureName
  if (!XIAOHEI_STRUCTURE_NAMES.includes(structure)) return undefined
  const theme = pick(obj.theme)
  const coreIdea = pick(obj.coreIdea)
  const characterAction = pick(obj.characterAction)
  if (!theme || !coreIdea || !characterAction) return undefined
  const parsedAfter = Number(obj.afterParagraph ?? 0)
  const qa = sanitizeQa(obj.qa)
  return {
    id: pick(obj.id) || uid('ish_'),
    afterParagraph: Number.isFinite(parsedAfter) ? Math.max(0, Math.round(parsedAfter)) : 0,
    theme,
    coreIdea,
    structure,
    characterAction,
    elements: list(obj.elements, 6),
    labels: list(obj.labels, 8),
    composition: pick(obj.composition) || undefined,
    promptSnapshot: pick(obj.promptSnapshot) || undefined,
    taskId: pick(obj.taskId) || undefined,
    generatedAt: typeof obj.generatedAt === 'number' ? obj.generatedAt : undefined,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
    qa,
    manualApproved: obj.manualApproved === true ? true : undefined,
  }
}

export function sanitizeIpSnapshot(raw: unknown): IllustrationIpSnapshot {
  if (!raw || typeof raw !== 'object') return defaultIpSnapshot()
  const obj = raw as Record<string, unknown>
  const mode = obj.mode === 'custom' ? 'custom' : 'xiaohei'
  return {
    mode,
    id: pick(obj.id) || undefined,
    name: pick(obj.name) || (mode === 'xiaohei' ? '小黑' : '原创 IP'),
    brief: pick(obj.brief),
    appearance: pick(obj.appearance),
    outfit: pick(obj.outfit),
    colors: pick(obj.colors),
    personality: pick(obj.personality),
    templateId: isIpTemplateId(obj.templateId) ? obj.templateId : undefined,
    sheetBlob: obj.sheetBlob instanceof Blob ? obj.sheetBlob : undefined,
    sheetMime: pick(obj.sheetMime) || undefined,
  }
}

export function sanitizeSource(raw: unknown): IllustrationSource | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const source: IllustrationSource = {
    kind: obj.kind === 'xhs' ? 'xhs' : 'reverse',
    title: pick(obj.title) || undefined,
    author: pick(obj.author) || undefined,
    url: pick(obj.url) || undefined,
    caption: pick(obj.caption) || undefined,
    articleStyle: pick(obj.articleStyle) || undefined,
    styleBrief: pick(obj.styleBrief) || undefined,
    planId: pick(obj.planId) || undefined,
    planSignature: pick(obj.planSignature) || undefined,
  }
  const hasText =
    source.title ||
    source.author ||
    source.url ||
    source.caption ||
    source.articleStyle ||
    source.styleBrief ||
    source.planId
  return hasText ? source : undefined
}

function emptyComicCell(now = Date.now()): ComicCell {
  return { line: '', visual: '', updatedAt: now }
}

function sanitizeComicCell(raw: unknown): ComicCell | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  return {
    line: typeof obj.line === 'string' ? obj.line.slice(0, 40) : '',
    visual: typeof obj.visual === 'string' ? obj.visual.slice(0, 500) : '',
    taskId: pick(obj.taskId) || undefined,
    generatedAt: typeof obj.generatedAt === 'number' ? obj.generatedAt : undefined,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
    captionMode:
      obj.captionMode === 'contrast' || obj.captionMode === 'couplet'
        ? obj.captionMode
        : undefined,
    source: pick(obj.source) || undefined,
  }
}

export function sanitizeComicPage(raw: unknown): ComicPage | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const top = sanitizeComicCell(obj.top)
  const bottom = sanitizeComicCell(obj.bottom)
  if (!top && !bottom) return undefined
  const now = Date.now()
  return {
    id: pick(obj.id) || uid('cp_'),
    top: top ?? emptyComicCell(now),
    bottom: bottom ?? emptyComicCell(now),
  }
}

export function sanitizePublish(raw: unknown): IllustrationPublish | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const title = pick(obj.title)
  const body = typeof obj.body === 'string' ? obj.body.trim().slice(0, 2000) : ''
  if (!title && !body) return undefined
  const tags = list(obj.tags, 8)
  const cover = Number(obj.coverIndex)
  return {
    title,
    body,
    tags,
    coverIndex: Number.isFinite(cover) ? Math.max(0, Math.round(cover)) : 0,
    generatedAt: typeof obj.generatedAt === 'number' ? obj.generatedAt : undefined,
  }
}

/** 古风双格：复用 ComicPage 的 line/visual/taskId，只保留页面与发布文案。 */
export function sanitizeClassicComic(raw: unknown): ClassicComic | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const pages = Array.isArray(obj.pages)
    ? obj.pages
        .map(sanitizeComicPage)
        .filter((page): page is ComicPage => !!page)
    : []
  const publish = sanitizePublish(obj.publish)
  if (pages.length === 0 && !publish) return undefined
  return {
    template: 'classic-v1',
    pages,
    publish,
    scriptGeneratedAt:
      typeof obj.scriptGeneratedAt === 'number' ? obj.scriptGeneratedAt : undefined,
    copySource:
      obj.copySource === 'imitate' || obj.copySource === 'extract' ? obj.copySource : undefined,
    copyMode:
      obj.copyMode === 'mixed' || obj.copyMode === 'contrast' || obj.copyMode === 'couplet'
        ? obj.copyMode
        : undefined,
    tone: obj.tone === 'wry' || obj.tone === 'gentle' || obj.tone === 'sharp' ? obj.tone : undefined,
    figures: list(obj.figures, 12),
    referenceCopy:
      typeof obj.referenceCopy === 'string' ? obj.referenceCopy.trim().slice(0, 2000) : '',
    sceneEra:
      obj.sceneEra === 'auto' || obj.sceneEra === 'modern' || obj.sceneEra === 'ancient'
        ? obj.sceneEra
        : undefined,
  }
}

/** ADHD 行动卡：一步一个动作，字段全部按 i-have-adhd 的输出约束截断。 */
function sanitizeAdhdCard(raw: unknown): AdhdCard | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const action = pick(obj.action)
  if (!action) return undefined
  const bullets = Array.isArray(obj.bullets)
    ? obj.bullets
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
        .slice(0, 5)
        .map((item) => item.slice(0, 40))
    : []
  return {
    id: pick(obj.id) || uid('ad_'),
    action: action.slice(0, 40),
    timeEstimate: pick(obj.timeEstimate).slice(0, 20),
    bullets,
    done: pick(obj.done).slice(0, 40),
    visual: pick(obj.visual).slice(0, 500) || undefined,
    taskId: pick(obj.taskId) || undefined,
    generatedAt: typeof obj.generatedAt === 'number' ? obj.generatedAt : undefined,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  }
}

export function sanitizeAdhdDeck(raw: unknown): AdhdDeck | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.cards)) return undefined
  const cards = obj.cards
    .map(sanitizeAdhdCard)
    .filter((card): card is AdhdCard => !!card)
    .slice(0, 10)
  return {
    template: 'adhd-v1',
    cards,
    title: pick(obj.title).slice(0, 60) || undefined,
    nextAction: pick(obj.nextAction).slice(0, 40) || undefined,
    scriptGeneratedAt:
      typeof obj.scriptGeneratedAt === 'number' ? obj.scriptGeneratedAt : undefined,
  }
}

export function sanitizeProject(raw: unknown): IllustrationProject | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const id = pick(obj.id)
  if (!id) return undefined
  const now = Date.now()
  const shots = Array.isArray(obj.shots)
    ? obj.shots.map(sanitizeShot).filter((item): item is IllustrationShot => !!item)
    : []
  // 项目模板只表示单张配图模板；古风和 ADHD 的模板由各自子树保存。
  const template: IllustrationProject['template'] =
    obj.template === 'single-caption-v1' || obj.template === 'legacy'
      ? obj.template
      : 'legacy'
  return {
    id,
    title: pick(obj.title) || '未命名配图',
    article: typeof obj.article === 'string' ? obj.article : '',
    articleUpdatedAt: typeof obj.articleUpdatedAt === 'number' ? obj.articleUpdatedAt : now,
    planGeneratedAt: typeof obj.planGeneratedAt === 'number' ? obj.planGeneratedAt : undefined,
    shots,
    ip: sanitizeIpSnapshot(obj.ip),
    source: sanitizeSource(obj.source),
    classic: sanitizeClassicComic(obj.classic),
    adhd: sanitizeAdhdDeck(obj.adhd),
    template,
    publish: sanitizePublish(obj.publish),
    useIpReference: obj.useIpReference !== false,
    autoQa: obj.autoQa !== false,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : now,
  }
}

export function splitParagraphs(article: string): string[] {
  return article
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
}

/** afterParagraph: 0 = 开头，1 = 第 1 段后。 */
export function paragraphAt(article: string, afterParagraph: number): string {
  const paragraphs = splitParagraphs(article)
  if (afterParagraph <= 0) return ''
  return paragraphs[Math.min(paragraphs.length - 1, afterParagraph - 1)] ?? ''
}

export function isPlanStale(project: IllustrationProject): boolean {
  return project.shots.length > 0 && !!project.planGeneratedAt && project.articleUpdatedAt > project.planGeneratedAt
}

export function isShotStale(shot: IllustrationShot): boolean {
  return !!shot.generatedAt && shot.updatedAt > shot.generatedAt
}

export function shotTaskStatus(
  shot: Pick<IllustrationShot, 'taskId'>,
  task: TaskRecord | undefined,
): ShotTaskStatus {
  if (!shot.taskId) return 'planned'
  if (!task) return 'missing'
  if (task.status === 'running') return 'running'
  if (task.status === 'completed' || task.status === 'partial') {
    return task.imageIds.length > 0 ? 'done' : 'failed'
  }
  if (task.status === 'cancelled') return 'cancelled'
  if (task.status === 'failed') return 'failed'
  return 'planned'
}

export function shotImageId(task: TaskRecord | undefined): string | undefined {
  return task?.imageIds[0]
}

export function shotImageKey(
  task: TaskRecord | undefined,
  image?: { doneAt?: number },
): string | undefined {
  const imageId = shotImageId(task)
  return task && imageId ? `${task.id}:${imageId}:${image?.doneAt ?? 0}` : undefined
}

export function countDoneShots(
  project: IllustrationProject,
  tasks: Record<string, TaskRecord>,
): number {
  return project.shots.filter((shot) => shotTaskStatus(shot, shot.taskId ? tasks[shot.taskId] : undefined) === 'done').length
}
