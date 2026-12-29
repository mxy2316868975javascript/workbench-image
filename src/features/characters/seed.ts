import {
  ATUAN_SHOT_IDS,
  buildAtuanDraft,
  buildDolphinDraft,
  buildProfessionalAdvisorDraft,
  buildProfessionalLeadDraft,
  buildProfessionalSpecialistDraft,
  buildTwinTailsDraft,
  type CharacterCard,
  type CharacterDraft,
  DOLPHIN_SHOT_IDS,
  isUnmodifiedCurrentDolphin,
  isUnmodifiedGlossyDolphin,
  isUnmodifiedLegacyDolphin,
  isUnmodifiedVintageDolphin,
  listCharacters,
  type PreparedImage,
  saveCharacter,
} from '@/lib/characters'
import { getDB } from '@/lib/db/core'
import { prepareImageBlob } from '@/lib/image-file'

interface SeedReference {
  image: string
  shotId?: string
  label?: string
}

interface SeedDefinition {
  key: string
  name: string
  image: string
  references?: SeedReference[]
  build: () => CharacterDraft
}

const SEEDS: SeedDefinition[] = [
  { key: 'seed:character:twin-tails:v1', name: '双马尾', image: 'seed/twin-tails.webp', build: buildTwinTailsDraft },
  {
    key: 'seed:character:professional-advisor:v1',
    name: '知性顾问',
    image: 'seed/professional-advisor.webp',
    build: buildProfessionalAdvisorDraft,
  },
  {
    key: 'seed:character:professional-lead:v1',
    name: '干练主理人',
    image: 'seed/professional-lead.webp',
    build: buildProfessionalLeadDraft,
  },
  {
    key: 'seed:character:professional-specialist:v1',
    name: '温柔专家',
    image: 'seed/professional-specialist.webp',
    build: buildProfessionalSpecialistDraft,
  },
  {
    key: 'seed:character:atuan:v1',
    name: '阿团',
    image: 'seed/atuan/cover.jpg',
    references: [
      { image: 'seed/atuan/front.jpg', shotId: ATUAN_SHOT_IDS.front, label: '三视图 · 正面' },
      { image: 'seed/atuan/side.jpg', shotId: ATUAN_SHOT_IDS.side, label: '三视图 · 侧面' },
      { image: 'seed/atuan/back.jpg', shotId: ATUAN_SHOT_IDS.back, label: '三视图 · 背面' },
      { image: 'seed/atuan/expression.jpg', shotId: ATUAN_SHOT_IDS.expression, label: '表情设定集' },
      { image: 'seed/atuan/outfit.jpg', shotId: ATUAN_SHOT_IDS.outfit, label: '服装设定集' },
      { image: 'seed/atuan/props.jpg', shotId: ATUAN_SHOT_IDS.props, label: '标志物 / 道具' },
      { image: 'seed/atuan/poses.jpg', shotId: ATUAN_SHOT_IDS.poses, label: '动作 / 姿势库' },
      { image: 'seed/atuan/comic.jpg', shotId: ATUAN_SHOT_IDS.comic, label: '双格漫画样张' },
    ],
    build: buildAtuanDraft,
  },
  {
    key: 'seed:character:dolphin:v4',
    name: '豚啵啵',
    image: 'seed/dolphin/cover.jpg',
    references: [
      { image: 'seed/dolphin/front.jpg', shotId: DOLPHIN_SHOT_IDS.front, label: '三视图 · 正面' },
      { image: 'seed/dolphin/side.jpg', shotId: DOLPHIN_SHOT_IDS.side, label: '三视图 · 侧面' },
      { image: 'seed/dolphin/back.jpg', shotId: DOLPHIN_SHOT_IDS.back, label: '三视图 · 背面' },
      {
        image: 'seed/dolphin/three-view-sheet.jpg',
        shotId: DOLPHIN_SHOT_IDS.threeViewSheet,
        label: '三视图与细节设定板',
      },
      {
        image: 'seed/dolphin/expression-pose-sheet.jpg',
        shotId: DOLPHIN_SHOT_IDS.expressionPoseSheet,
        label: '表情动作设定板',
      },
    ],
    build: buildDolphinDraft,
  },
]

const DOLPHIN_SEED_KEY = 'seed:character:dolphin:v4'
const LEGACY_DOLPHIN_KEYS = ['seed:character:dolphin:v1', 'seed:character:dolphin:v2', 'seed:character:dolphin:v3']

let running: Promise<number> | null = null

async function prepareSeedAssets(seed: Pick<SeedDefinition, 'name' | 'image' | 'references'>): Promise<{
  cover: PreparedImage
  addReferences: PreparedImage[]
}> {
  const response = await fetch(`${import.meta.env.BASE_URL}${seed.image}`)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const blob = await response.blob()
  const cover = await prepareImageBlob(blob, undefined, { maxEdge: 1024 })

  // 参考图逐张注入；某张失败时保留角色卡和其余参考图，避免整张卡注入失败。
  const addReferences: PreparedImage[] = []
  for (const reference of seed.references ?? []) {
    try {
      const refResponse = await fetch(`${import.meta.env.BASE_URL}${reference.image}`)
      if (!refResponse.ok) throw new Error(`HTTP ${refResponse.status}`)
      const refBlob = await refResponse.blob()
      const prepared = await prepareImageBlob(refBlob, undefined, { maxEdge: 1024 })
      prepared.shotId = reference.shotId ?? null
      prepared.label = reference.label ?? null
      addReferences.push(prepared)
    } catch (cause) {
      console.warn(`[角色卡] 内置角色「${seed.name}」参考图「${reference.image}」注入失败`, cause)
    }
  }
  return { cover, addReferences }
}

async function migrateDolphinV4(cards: CharacterCard[]): Promise<{ migrated: boolean; failed: boolean }> {
  const db = await getDB()
  if (await db.get('settings', DOLPHIN_SEED_KEY)) return { migrated: false, failed: false }
  const legacyFlags = await Promise.all(LEGACY_DOLPHIN_KEYS.map((key) => db.get('settings', key)))
  const hasLegacyKey = legacyFlags.some(Boolean)

  const existing = cards.find((card) => card.name === '豚啵啵')
  if (!existing) {
    // 旧版豚啵啵已被用户删除，不再自动复活
    if (hasLegacyKey) await db.put('settings', true, DOLPHIN_SEED_KEY)
    return { migrated: false, failed: false }
  }
  const unmodified =
    isUnmodifiedLegacyDolphin(existing) ||
    isUnmodifiedVintageDolphin(existing) ||
    isUnmodifiedGlossyDolphin(existing) ||
    isUnmodifiedCurrentDolphin(existing)
  if (!unmodified) {
    await db.put('settings', true, DOLPHIN_SEED_KEY)
    console.info('[角色卡] 豚啵啵角色卡已被用户修改，保留原卡，跳过内置卡自动升级')
    return { migrated: false, failed: false }
  }

  const seed = SEEDS.find((item) => item.key === DOLPHIN_SEED_KEY)
  if (!seed) return { migrated: false, failed: false }
  try {
    const hasExistingReferences = existing.referenceImageIds.length > 0
    const newReferenceShots = new Set<string>([DOLPHIN_SHOT_IDS.front, DOLPHIN_SHOT_IDS.side, DOLPHIN_SHOT_IDS.back])
    const migrationSeed = hasExistingReferences
      ? {
          ...seed,
          references: (seed.references ?? []).filter(
            (reference) => reference.shotId !== undefined && newReferenceShots.has(reference.shotId),
          ),
        }
      : seed
    const { addReferences } = await prepareSeedAssets(migrationSeed)
    await saveCharacter({
      id: existing.id,
      draft: seed.build(),
      cover: null,
      removeCover: false,
      addReferences,
      removeReferenceIds: [],
      addAssets: [],
      removeAssetImageIds: [],
    })
    await db.put('settings', true, DOLPHIN_SEED_KEY)
    return { migrated: true, failed: false }
  } catch (cause) {
    console.warn('[角色卡] 豚啵啵内置卡自动升级失败', cause)
    return { migrated: false, failed: true }
  }
}

async function runSeed(): Promise<number> {
  const db = await getDB()
  const cards = await listCharacters()
  const names = new Set(cards.map((card) => card.name))
  let added = 0

  const migration = await migrateDolphinV4(cards)
  if (migration.migrated) added += 1

  for (const seed of SEEDS) {
    if (await db.get('settings', seed.key)) continue
    if (migration.failed && seed.key === DOLPHIN_SEED_KEY) continue
    if (names.has(seed.name)) {
      await db.put('settings', true, seed.key)
      continue
    }

    try {
      const { cover, addReferences } = await prepareSeedAssets(seed)
      await saveCharacter({
        id: null,
        draft: seed.build(),
        cover,
        removeCover: false,
        addReferences,
        removeReferenceIds: [],
        addAssets: [],
        removeAssetImageIds: [],
      })
      await db.put('settings', true, seed.key)
      names.add(seed.name)
      added += 1
    } catch (cause) {
      console.warn(`[角色卡] 内置角色「${seed.name}」注入失败`, cause)
    }
  }

  return added
}

/**
 * 首次打开角色资产库时注入内置示例角色。
 * 每个角色只注入一次；用户删除后不会自动复活。
 */
export function seedBuiltinCharacters(): Promise<number> {
  if (!running) {
    running = runSeed().finally(() => {
      running = null
    })
  }
  return running
}
