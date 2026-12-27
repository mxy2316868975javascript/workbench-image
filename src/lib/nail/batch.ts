/** 美甲批次分组与创建：把同批次子项目聚合，并按 LLM 构思生成一批独立草稿。 */

import { applyConceptToSpec, type NailConcept } from './concept.ts'
import { createNailDraft } from './plan.ts'
import { DEFAULT_NAIL_SPEC } from './presets.ts'
import type { NailBatchInfo, NailDraft, NailPlatform, NailSpec } from './types.ts'

export type NailBatchBaseSpec = Partial<Pick<NailSpec, 'shape' | 'length' | 'sizeSystem' | 'sizes'>>

export interface NailBatchCreateOptions {
  name: string
  count: number
  platform: NailPlatform
  spec?: NailBatchBaseSpec
  brand?: string
  skuPrefix?: string
  autoGenerate?: boolean
}

export interface BuildNailBatchDraftsInput {
  name: string
  concepts: NailConcept[]
  platform: NailPlatform
  spec?: NailBatchBaseSpec
  brand?: string
  skuPrefix?: string
  batchId?: string
  createdAt?: string
}

export function buildNailBatchDrafts(input: BuildNailBatchDraftsInput): {
  batch: { id: string; name: string; size: number; createdAt: string }
  drafts: NailDraft[]
} {
  const createdAt = input.createdAt ?? new Date().toISOString()
  const batchId = input.batchId ?? crypto.randomUUID()
  const name = input.name.trim() || `Nail Collection ${createdAt.slice(0, 10)}`
  const size = input.concepts.length
  const skuPrefix = input.skuPrefix?.trim() ?? ''
  const drafts = input.concepts.map((concept, index) => {
    const order = String(index + 1).padStart(2, '0')
    const batch: NailBatchInfo = { id: batchId, name, index, size, createdAt }
    const baseSpec = { ...DEFAULT_NAIL_SPEC, ...input.spec }
    return createNailDraft('listing', {
      name: concept.name,
      brand: input.brand?.trim() ?? '',
      sku: skuPrefix ? `${skuPrefix}-${order}` : '',
      platform: input.platform,
      spec: applyConceptToSpec(baseSpec, concept),
      designPrompt: concept.designPrompt,
      copy: concept.copy,
      concept,
      batch,
    })
  })
  return { batch: { id: batchId, name, size, createdAt }, drafts }
}

export interface BatchGroupableProject {
  id: string
  updatedAt: number
  draft: {
    name: string
    batch: NailBatchInfo | null
  }
}

export type NailProjectGroup<T extends BatchGroupableProject> =
  | { kind: 'batch'; id: string; name: string; createdAt: string; size: number; projects: T[] }
  | { kind: 'single'; id: string; project: T }

/** 按项目列表原顺序分组；同一批次的子项目按 batch.index 升序。 */
export function groupNailProjects<T extends BatchGroupableProject>(projects: T[]): NailProjectGroup<T>[] {
  const groups: NailProjectGroup<T>[] = []
  const batchGroups = new Map<string, Extract<NailProjectGroup<T>, { kind: 'batch' }>>()
  for (const project of projects) {
    const batch = project.draft.batch
    if (!batch) {
      groups.push({ kind: 'single', id: project.id, project })
      continue
    }
    const existing = batchGroups.get(batch.id)
    if (existing) {
      existing.projects.push(project)
      continue
    }
    const group: Extract<NailProjectGroup<T>, { kind: 'batch' }> = {
      kind: 'batch',
      id: batch.id,
      name: batch.name,
      createdAt: batch.createdAt,
      size: batch.size,
      projects: [project],
    }
    batchGroups.set(batch.id, group)
    groups.push(group)
  }
  for (const group of batchGroups.values()) {
    group.projects.sort((a, b) => (a.draft.batch?.index ?? 0) - (b.draft.batch?.index ?? 0))
  }
  return groups
}

/** 取出一个批次的子项目，按批次内序号排列。 */
export function batchProjects<T extends BatchGroupableProject>(projects: T[], batchId: string): T[] {
  return projects
    .filter((project) => project.draft.batch?.id === batchId)
    .sort((a, b) => (a.draft.batch?.index ?? 0) - (b.draft.batch?.index ?? 0))
}
