import {
  type ComicPageDraft,
  type ComicScript,
  MAX_PAGES,
  MAX_SCRIPT_SOURCE,
  type PagePlanItem,
  type ReviewableStep,
  SCRIPT_STAGES,
  type ScriptReview,
  type ScriptStage,
  type StoryboardPage,
} from './comic.ts'

export function hasScriptContent(script: ComicScript, stage: ScriptStage): boolean {
  if (stage === 'brief') return script.brief !== null
  return script[stage].length > 0
}

function validIds(ids: string[]) {
  return ids.length > 0 && ids.length <= MAX_PAGES && ids.every((id) => id.trim()) && new Set(ids).size === ids.length
}

export function isScriptStepComplete(script: ComicScript, step: ScriptStage): boolean {
  switch (step) {
    case 'source':
      return Boolean(script.source.trim() && script.source.length <= MAX_SCRIPT_SOURCE)
    case 'brief': {
      const brief = script.brief
      return Boolean(brief && [brief.claim, brief.audience, brief.emotion, brief.action].every((text) => text.trim()))
    }
    case 'beats':
      return (
        validIds(script.beats.map((beat) => beat.id)) &&
        script.beats.every((beat) => beat.summary.trim() && beat.emotion.trim())
      )
    case 'pagePlan': {
      const beats = new Set(script.beats.map((beat) => beat.id))
      return (
        validIds(script.pagePlan.map((page) => page.id)) &&
        script.pagePlan.every(
          (page) =>
            page.title.trim() &&
            page.goal.trim() &&
            (beats.size === 0 || page.beatIds.length > 0) &&
            page.beatIds.every((id) => beats.has(id)),
        )
      )
    }
    case 'storyboard':
      return (
        validIds(script.storyboard.map((page) => page.pageId)) &&
        (!script.pagePlan.length ||
          (script.pagePlan.length === script.storyboard.length &&
            script.pagePlan.every((page, index) => page.id === script.storyboard[index]?.pageId))) &&
        script.storyboard.every(
          (page) =>
            page.panels.length === 2 &&
            page.panels.every(
              (panel) =>
                (panel.scene ?? '').trim() &&
                (panel.headline ?? '').trim() &&
                (panel.action ?? '').trim() &&
                (panel.expression ?? '').trim(),
            ),
        )
      )
  }
}

function upstream(step: ReviewableStep) {
  return SCRIPT_STAGES.slice(0, SCRIPT_STAGES.indexOf(step))
}

function sameStageValue(before: ComicScript[ScriptStage], after: ComicScript[ScriptStage]): boolean {
  return before === after || JSON.stringify(before) === JSON.stringify(after)
}

export function upstreamChanges(before: ComicScript, after: ComicScript, step: ReviewableStep): ScriptStage[] {
  return upstream(step).filter(
    (stage) =>
      !sameStageValue(before[stage], after[stage]) ||
      (stage !== 'source' && before.stale?.[stage] !== after.stale?.[stage]),
  )
}

export function canGenerateScriptStep(script: ComicScript, step: ReviewableStep): boolean {
  const required: Record<ReviewableStep, ScriptStage[]> = {
    brief: ['source'],
    beats: ['source', 'brief'],
    pagePlan: ['beats'],
    storyboard: ['source', 'pagePlan'],
  }
  return (
    upstream(step).every((stage) => stage === 'source' || !script.stale?.[stage]) &&
    required[step].every((stage) => isScriptStepComplete(script, stage))
  )
}

export function canConfirmScriptStep(script: ComicScript, step: ReviewableStep) {
  return (
    Boolean(script.stale?.[step]) &&
    isScriptStepComplete(script, step) &&
    upstream(step).every((stage) => stage === 'source' || !script.stale?.[stage])
  )
}

function withReview(script: ComicScript, stale: ScriptReview): ComicScript {
  const next = { ...script }
  if (Object.keys(stale).length) next.stale = stale
  else delete next.stale
  return next
}

export function confirmScriptStep(script: ComicScript, step: ReviewableStep): ComicScript {
  if (!canConfirmScriptStep(script, step)) return script
  const stale = { ...script.stale }
  delete stale[step]
  return withReview(script, stale)
}

/** 编辑只标记已有下游内容，不清空任何稿件；相同的生成结果也可完成本步复核。 */
export function patchComicScript(
  script: ComicScript,
  patch: Partial<Omit<ComicScript, 'stale'>>,
  mode: 'edit' | 'generated' = 'edit',
): ComicScript {
  const next = { ...script }
  const stale = { ...script.stale }
  let changed = false
  for (const [index, stage] of SCRIPT_STAGES.entries()) {
    const value = patch[stage]
    if (value === undefined) continue
    if (!sameStageValue(script[stage], value)) {
      changed = true
      Object.assign(next, { [stage]: value })
      for (const later of SCRIPT_STAGES.slice(index + 1)) {
        if (later !== 'source' && hasScriptContent(next, later)) stale[later] = stage
      }
    }
    if (
      stage !== 'source' &&
      stale[stage] &&
      (!hasScriptContent(next, stage) ||
        (mode === 'generated' && canGenerateScriptStep({ ...next, stale }, stage) && isScriptStepComplete(next, stage)))
    ) {
      delete stale[stage]
      changed = true
    }
  }
  return changed ? withReview(next, stale) : script
}

export function canApplyScript(script: ComicScript): boolean {
  return isScriptStepComplete(script, 'storyboard') && !Object.keys(script.stale ?? {}).length
}

export function emptyStoryboardPage(pageId: string): StoryboardPage {
  const empty = { headline: '', action: '', expression: '', scene: '', shot: '', composition: '', props: '' }
  return {
    pageId,
    panels: [{ ...empty }, { ...empty }],
  }
}

/** 显式按规划重排，保留相同页的两格文字；调用前需提示哪些旧页将移除。 */
export function alignStoryboard(plan: PagePlanItem[], board: StoryboardPage[]) {
  const byId = new Map(board.map((page) => [page.pageId, page]))
  return plan.map((page) => byId.get(page.id) ?? emptyStoryboardPage(page.id))
}

export function storyboardApplyDiff(board: StoryboardPage[], pages: ComicPageDraft[]) {
  const byId = new Map(pages.map((page, index) => [page.id, { page, index }]))
  const incoming = new Set(board.map((page) => page.pageId))
  let addedPages = 0
  let movedPages = 0
  let replacedTitles = 0
  let replacedScenes = 0
  let filledTitles = 0
  let filledScenes = 0
  let keptImages = 0
  for (const [index, item] of board.entries()) {
    const existing = byId.get(item.pageId)
    if (!existing) {
      addedPages++
      continue
    }
    if (existing.index !== index) movedPages++
    item.panels.forEach((panel, slot) => {
      const old = existing.page.panels[slot]
      if (!old) return
      if (old.title !== panel.headline) {
        if (old.title) replacedTitles++
        else filledTitles++
      }
      if (old.scene !== panel.scene) {
        if (old.scene) replacedScenes++
        else filledScenes++
      }
      if (old.selectedImageId || old.selectedImage) keptImages++
    })
  }
  const removedPages = pages.flatMap((page, index) =>
    incoming.has(page.id)
      ? []
      : [
          {
            id: page.id,
            number: index + 1,
            edited: page.panels.some((panel) =>
              Boolean(
                panel.title ||
                  panel.scene ||
                  panel.action ||
                  panel.expression ||
                  panel.selectedImageId ||
                  panel.selectedImage ||
                  !panel.useReference,
              ),
            ),
            images: page.panels.filter((panel) => panel.selectedImageId || panel.selectedImage).length,
          },
        ],
  )
  return {
    addedPages,
    movedPages,
    replacedTitles,
    replacedScenes,
    filledTitles,
    filledScenes,
    keptImages,
    removedPages,
  }
}
