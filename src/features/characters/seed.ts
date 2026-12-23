import {
  ATUAN_SHOT_IDS,
  buildAtuanDraft,
  buildDolphinDraft,
  buildProfessionalAdvisorDraft,
  buildProfessionalLeadDraft,
  buildProfessionalSpecialistDraft,
  buildTwinTailsDraft,
  type CharacterDraft,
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
    key: 'seed:character:dolphin:v1',
    name: '豚啵啵',
    image: 'seed/dolphin/cover.png',
    build: buildDolphinDraft,
  },
]

let running: Promise<number> | null = null

async function runSeed(): Promise<number> {
  const db = await getDB()
  const cards = await listCharacters()
  const names = new Set(cards.map((card) => card.name))
  let added = 0

  for (const seed of SEEDS) {
    if (await db.get('settings', seed.key)) continue
    if (names.has(seed.name)) {
      await db.put('settings', true, seed.key)
      continue
    }

    try {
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
