import { useCallback, useEffect, useRef, useState } from 'react'
import {
  type CharacterCard,
  deleteCharacter,
  duplicateCharacter,
  getCharacterImage,
  listCharacters,
  type SaveCharacterInput,
  saveCharacter,
  seedExampleCharacters,
  setCharacterFlags,
} from '@/lib/characters'
import { messageOf } from '@/lib/errors'

export type CharacterStatus = 'loading' | 'ready' | 'error'

export interface UseCharactersResult {
  items: CharacterCard[]
  covers: Record<string, string>
  status: CharacterStatus
  error: string | null
  reload: () => Promise<void>
  save: (input: SaveCharacterInput) => Promise<CharacterCard>
  remove: (id: string) => Promise<void>
  duplicate: (id: string) => Promise<void>
  toggleFavorite: (card: CharacterCard) => Promise<void>
  toggleArchived: (card: CharacterCard) => Promise<void>
  seed: () => Promise<number>
}

/** 角色卡列表与封面 URL 的加载器；Blob 不放进全局 store。 */
export function useCharacters(): UseCharactersResult {
  const [items, setItems] = useState<CharacterCard[]>([])
  const [covers, setCovers] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<CharacterStatus>('loading')
  const [error, setError] = useState<string | null>(null)

  const aliveRef = useRef(true)
  const requestRef = useRef(0)
  const coverUrlsRef = useRef<string[]>([])

  const reload = useCallback(async (silent = false) => {
    const requestId = ++requestRef.current
    if (!silent) setStatus('loading')
    setError(null)

    try {
      const cards = await listCharacters()
      const nextCovers: Record<string, string> = {}
      const nextUrls: string[] = []

      await Promise.all(
        cards.map(async (card) => {
          if (!card.coverImageId) return
          const image = await getCharacterImage(card.coverImageId)
          if (!image) return

          const url = URL.createObjectURL(image.blob)
          nextUrls.push(url)
          nextCovers[card.id] = url
        }),
      )

      if (!aliveRef.current || requestId !== requestRef.current) {
        for (const url of nextUrls) URL.revokeObjectURL(url)
        return
      }

      for (const url of coverUrlsRef.current) URL.revokeObjectURL(url)
      coverUrlsRef.current = nextUrls

      setItems(cards)
      setCovers(nextCovers)
      setStatus('ready')
    } catch (cause) {
      if (!aliveRef.current || requestId !== requestRef.current) return
      setError(messageOf(cause))
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    aliveRef.current = true
    void reload()

    return () => {
      aliveRef.current = false
      for (const url of coverUrlsRef.current) URL.revokeObjectURL(url)
      coverUrlsRef.current = []
    }
  }, [reload])

  const save = useCallback(
    async (input: SaveCharacterInput) => {
      const card = await saveCharacter(input)
      await reload(true)
      return card
    },
    [reload],
  )

  const remove = useCallback(
    async (id: string) => {
      await deleteCharacter(id)
      await reload(true)
    },
    [reload],
  )

  const duplicate = useCallback(
    async (id: string) => {
      await duplicateCharacter(id)
      await reload(true)
    },
    [reload],
  )

  const toggleFavorite = useCallback(
    async (card: CharacterCard) => {
      await setCharacterFlags(card.id, { favorite: !card.favorite })
      await reload(true)
    },
    [reload],
  )

  const toggleArchived = useCallback(
    async (card: CharacterCard) => {
      await setCharacterFlags(card.id, { archived: card.archived === 1 ? 0 : 1 })
      await reload(true)
    },
    [reload],
  )

  const seed = useCallback(async () => {
    const count = await seedExampleCharacters()
    await reload(true)
    return count
  }, [reload])

  return {
    items,
    covers,
    status,
    error,
    reload: () => reload(),
    save,
    remove,
    duplicate,
    toggleFavorite,
    toggleArchived,
    seed,
  }
}
