import {
  buildProfessionalAdvisorDraft,
  buildProfessionalLeadDraft,
  buildProfessionalSpecialistDraft,
  buildTwinTailsDraft,
  type CharacterDraft,
  listCharacters,
  saveCharacter,
} from '@/lib/characters'
import { getDB } from '@/lib/db/core'
import { prepareImageBlob } from '@/lib/image-file'

interface SeedDefinition {
  key: string
  name: string
  image: string
  build: () => CharacterDraft
}

const SEEDS: SeedDefinition[] = [
  { key: 'seed:character:twin-tails:v1', name: '双马尾', image: 'seed/twin-tails.png', build: buildTwinTailsDraft },
  {
    key: 'seed:character:professional-advisor:v1',
    name: '知性顾问',
    image: 'seed/professional-advisor.png',
    build: buildProfessionalAdvisorDraft,
  },
  {
    key: 'seed:character:professional-lead:v1',
    name: '干练主理人',
    image: 'seed/professional-lead.png',
    build: buildProfessionalLeadDraft,
  },
  {
    key: 'seed:character:professional-specialist:v1',
    name: '温柔专家',
    image: 'seed/professional-specialist.png',
    build: buildProfessionalSpecialistDraft,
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
      await saveCharacter({
        id: null,
        draft: seed.build(),
        cover,
        removeCover: false,
        addReferences: [],
        removeReferenceIds: [],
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
