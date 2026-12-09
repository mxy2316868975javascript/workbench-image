import {
  Camera,
  Check,
  Copy,
  Gauge,
  ImagePlus,
  Maximize2,
  Plus,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash,
  Upload,
  X,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import { useImageViewer, type ViewerImage } from '@/components/image-viewer'
import { Badge, Button, Field, IconButton, Input, Modal, Select, Spinner, Textarea } from '@/components/ui'
import {
  appendSourceNote,
  buildShotPrompt,
  CHARACTER_COLOR_ROLE_LABELS,
  type CharacterAsset,
  type CharacterAssetKind,
  type CharacterCard,
  type CharacterColor,
  type CharacterDraft,
  type CharacterImport,
  type CharacterOptimizePatch,
  type CharacterPersona,
  type CharacterShot,
  deleteGeneratedImages,
  draftFromCard,
  ensureThreeViewShots,
  getCharacterImage,
  MAX_PALETTE,
  MAX_REFERENCES,
  normalizeDraft,
  type PreparedImage,
  reassignCharacterImages,
  type SaveCharacterInput,
  saveGeneratedImage,
  validateDraft,
  withDefaultShots,
} from '@/lib/characters'
import { cn } from '@/lib/cn'
import { addGeneration } from '@/lib/db/history'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl, dataUrlToBlob } from '@/lib/image-data'
import { prepareImageBlob, prepareImageFile, REFERENCE_MAX_EDGE } from '@/lib/image-file'
import { useAppStore } from '@/store/appStore'
import { characterChanges } from '../characterEditing'
import type { ShotResult } from '../useShotGeneration'
import { CalibrateDialog } from './CalibrateDialog'
import { CharacterAssetEditor } from './CharacterAssetEditor'
import { type AvailableReference, GenerationPanel } from './GenerationPanel'
import { OptimizeCardDialog } from './OptimizeCardDialog'

const HEX_PATTERN = /^#[0-9a-f]{6}$/i

type EditorTab = 'profile' | 'assets' | 'shots'

interface PendingAssetImage {
  prepared: PreparedImage
  kind: CharacterAssetKind
  assetId: string
  url: string
}

interface ReferenceItem {
  id: string
  url: string
  dataUrl: string | null
  prepared: PreparedImage | null
  shotId?: string
  label?: string | null
}

interface CharacterEditorBaseProps {
  onSave: (input: SaveCharacterInput) => Promise<CharacterCard>
  onSaved: (card: CharacterCard) => void
  onClose: () => void
}

type CharacterEditorProps = CharacterEditorBaseProps &
  ({ card: CharacterCard; importData?: null } | { card: null; importData: CharacterImport })

function colorValue(hex: string): string {
  return HEX_PATTERN.test(hex) ? hex : '#FFFFFF'
}

export function CharacterEditor(props: CharacterEditorProps) {
  const { onSave, onSaved, onClose } = props
  const card = props.card
  const importData = props.card ? null : props.importData
  const pushToast = useAppStore((state) => state.pushToast)
  const viewer = useImageViewer()

  const [activeTab, setActiveTab] = useState<EditorTab>('profile')
  const [sessionId] = useState(() => crypto.randomUUID())
  const [draft, setDraft] = useState<CharacterDraft>(() => {
    const base = props.card ? withDefaultShots(draftFromCard(props.card)) : withDefaultShots(props.importData.character)
    const withViews = ensureThreeViewShots(base)
    const coverId = props.card?.coverImageId
    if (!coverId) return withViews
    return {
      ...withViews,
      shots: withViews.shots.map((shot) =>
        shot.promptMode === 'legacy' && shot.role !== 'cover' && shot.referenceIds.length === 0
          ? { ...shot, referenceIds: [coverId] }
          : shot,
      ),
    }
  })
  const [coverPreview, setCoverPreview] = useState<string | null>(null)
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null)
  const [coverMode, setCoverMode] = useState<'keep' | 'remove' | 'replace'>('keep')
  const [pendingCover, setPendingCover] = useState<PreparedImage | null>(null)
  const [references, setReferences] = useState<ReferenceItem[]>([])
  const [removedReferenceIds, setRemovedReferenceIds] = useState<string[]>([])
  const [pendingAssets, setPendingAssets] = useState<PendingAssetImage[]>([])
  const [removedAssetImageIds, setRemovedAssetImageIds] = useState<string[]>([])
  const [assetImageUrls, setAssetImageUrls] = useState<Record<string, string>>({})
  const [optimizeOpen, setOptimizeOpen] = useState(false)
  const [calibrateOpen, setCalibrateOpen] = useState(false)
  const [loadingImages, setLoadingImages] = useState(Boolean(card?.coverImageId || card?.referenceImageIds.length))
  const [imageError, setImageError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [copied, setCopied] = useState(false)

  const [initial] = useState(() => normalizeDraft(draft))
  const [preparing, setPreparing] = useState(false)
  const [closeRequested, setCloseRequested] = useState(false)
  const alive = useRef(true)
  const savingRef = useRef(false)
  const stopGeneration = useRef<(() => void) | null>(null)
  const assetOwnedIds = useRef<Set<string>>(new Set())
  const viewerOpen = useRef(false)
  const markViewer = (open: boolean) => {
    viewerOpen.current = open
  }
  const stayButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const ownedUrlsRef = useRef<string[]>([])
  const coverInputRef = useRef<HTMLInputElement | null>(null)
  const referenceInputRef = useRef<HTMLInputElement | null>(null)

  const normalized = useMemo(() => normalizeDraft(draft), [draft])
  const errors = useMemo(() => validateDraft(normalized, references.length), [normalized, references.length])
  const textConfigured = isEndpointConfigured(ENDPOINTS.text)
  const imageConfigured = isEndpointConfigured(ENDPOINTS.image)
  const prompt = useMemo(() => {
    const shot = normalized.shots.find((item) => item.role === 'cover') ?? normalized.shots[0]
    return shot ? buildShotPrompt(normalized, shot) : ''
  }, [normalized])
  const availableReferences = useMemo<AvailableReference[]>(() => {
    const items: AvailableReference[] = []
    const coverId = pendingCover?.id ?? card?.coverImageId ?? null
    if (coverDataUrl && coverId) {
      items.push({ id: coverId, label: '封面', dataUrl: coverDataUrl, kind: 'cover' })
    }
    for (const item of references) {
      if (!item.dataUrl) continue
      const shot = draft.shots.find((entry) => entry.id === item.shotId)
      items.push({
        id: item.id,
        label: shot?.purpose || item.label || '参考图',
        dataUrl: item.dataUrl,
        kind: 'reference',
        shotId: item.shotId,
      })
    }
    return items
  }, [card?.coverImageId, coverDataUrl, draft.shots, pendingCover, references])
  const saveDraft = useMemo(
    () =>
      importData?.source.url
        ? { ...normalized, notes: appendSourceNote(normalized.notes, importData.source) }
        : normalized,
    [importData, normalized],
  )
  // 校准要出图、评分、改卡三件事同时可用；缺任何一项都不该让用户点进去空跑。
  const calibrateHint = !textConfigured
    ? '先在 .env 配置 VITE_TEXT_* 文本端点'
    : !imageConfigured
      ? '先在 .env 配置图片端点'
      : availableReferences.length === 0
        ? '至少需要一张封面或参考图才能对照评分'
        : '反复试拍并评分，按问题修改角色卡'

  const changes = characterChanges(initial, normalized, {
    coverChanged: coverMode === 'replace' || (coverMode === 'remove' && Boolean(card?.coverImageId)),
    added: references.filter((item) => item.prepared).length,
    removed: removedReferenceIds.length,
  })
  if (importData) changes.unshift('提取的角色卡尚未保存')
  if (preparing) changes.push('图片正在处理')
  const guarded = changes.length > 0 || generating || saving
  const blocker = useBlocker(guarded)
  const confirming = !saving && (closeRequested || blocker.state === 'blocked')

  useEffect(() => {
    if (saving && blocker.state === 'blocked') blocker.reset()
  }, [blocker, saving])

  useEffect(() => {
    if (!guarded) return
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [guarded])

  useLayoutEffect(() => {
    if (confirming) {
      if (!returnFocus.current && document.activeElement instanceof HTMLElement)
        returnFocus.current = document.activeElement
      stayButton.current?.focus()
    } else if (returnFocus.current) {
      const previous = returnFocus.current
      returnFocus.current = null
      if (previous !== document.body && previous.isConnected && previous.getClientRects().length) previous.focus()
      else document.getElementById('character-name')?.focus()
    }
  }, [confirming])

  const stay = () => {
    if (blocker.state === 'blocked') blocker.reset()
    setCloseRequested(false)
  }
  const requestClose = () => {
    if (viewerOpen.current) {
      viewer.close()
      return
    }
    if (savingRef.current) return
    if (confirming) {
      stay()
      return
    }
    if (!guarded) {
      onClose()
      return
    }
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setCloseRequested(true)
  }
  const discard = () => {
    if (savingRef.current) return
    alive.current = false
    stopGeneration.current?.()
    void deleteGeneratedImages(card?.id ?? sessionId, sessionId).catch((cause) =>
      console.warn('[角色卡] 清理未保存生成图失败', cause),
    )
    if (blocker.state === 'blocked') blocker.proceed()
    onClose()
  }

  const referencesRef = useRef(references)
  referencesRef.current = references

  const viewerImages = useMemo(() => {
    const items: ViewerImage[] = []
    if (coverPreview) {
      items.push({ id: 'cover', src: coverPreview, title: '封面', alt: '封面预览', downloadName: '封面' })
    }
    references.forEach((item, index) => {
      items.push({
        id: item.id,
        src: item.url,
        title: `参考图 ${index + 1}`,
        alt: '参考图',
        downloadName: `参考图-${index + 1}`,
      })
    })
    return items
  }, [coverPreview, references])

  const openViewer = (id: string) => {
    const index = viewerImages.findIndex((image) => image.id === id)
    if (index < 0) return
    viewer.open(viewerImages, index, { callbacks: { onOpenChange: markViewer } })
  }

  useEffect(() => {
    let cancelled = false

    async function loadImages() {
      if (!card) {
        setLoadingImages(false)
        return
      }

      const items: ReferenceItem[] = []

      if (card.coverImageId) {
        const image = await getCharacterImage(card.coverImageId)
        if (cancelled) return
        if (image) {
          const url = URL.createObjectURL(image.blob)
          ownedUrlsRef.current.push(url)
          const dataUrl = await blobToDataUrl(image.blob)
          if (cancelled) return
          setCoverPreview(url)
          setCoverDataUrl(dataUrl)
        }
      }

      for (const id of card.referenceImageIds) {
        const image = await getCharacterImage(id)
        if (cancelled) return
        if (!image) continue

        const url = URL.createObjectURL(image.blob)
        ownedUrlsRef.current.push(url)
        const dataUrl = await blobToDataUrl(image.blob)
        if (cancelled) return
        items.push({
          id,
          url,
          dataUrl,
          prepared: null,
          shotId: image.shotId ?? undefined,
          label: image.label ?? null,
        })
      }

      if (!cancelled) {
        setReferences(items)
        setLoadingImages(false)
      }
    }

    void loadImages().catch((cause) => {
      if (!cancelled) {
        setImageError(messageOf(cause))
        setLoadingImages(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [card])

  // 从笔记提取时，把原图压成初始参考图，第一次生成就有视觉锚点。
  useEffect(() => {
    if (card || !importData || importData.sourceImages.length === 0) return
    let cancelled = false
    void (async () => {
      setPreparing(true)
      const items: ReferenceItem[] = []
      try {
        for (const dataUrl of importData.sourceImages.slice(0, 3)) {
          try {
            const prepared = await prepareImageBlob(dataUrlToBlob(dataUrl), undefined, {
              maxEdge: REFERENCE_MAX_EDGE,
            })
            const url = URL.createObjectURL(prepared.blob)
            ownedUrlsRef.current.push(url)
            items.push({
              id: prepared.id,
              url,
              dataUrl: await blobToDataUrl(prepared.blob),
              prepared,
            })
          } catch (cause) {
            console.warn('[角色卡] 源图无法转为参考图', cause)
          }
        }
      } finally {
        if (!cancelled) setPreparing(false)
      }
      if (cancelled || items.length === 0) return
      setReferences((previous) => [...previous, ...items])
      setDraft((previous) => ({
        ...previous,
        shots: previous.shots.map((shot) =>
          shot.promptMode === 'legacy' && shot.referenceIds.length === 0
            ? { ...shot, referenceIds: items.map((item) => item.id) }
            : shot,
        ),
      }))
    })()
    return () => {
      cancelled = true
    }
  }, [card, importData])

  // 已保存的表情/动作图片：加载预览，并记录哪些图是槽位私有图（可以随槽位删除）。
  useEffect(() => {
    if (!card) return
    let cancelled = false
    const ids = [...new Set([...card.expressions, ...card.poses].map((item) => item.imageId).filter(Boolean))]
    void (async () => {
      for (const id of ids) {
        if (!id) continue
        const record = await getCharacterImage(id)
        if (!record || cancelled) continue
        if (record.kind === 'expression' || record.kind === 'pose') assetOwnedIds.current.add(id)
        const url = URL.createObjectURL(record.blob)
        ownedUrlsRef.current.push(url)
        if (!cancelled) setAssetImageUrls((previous) => ({ ...previous, [id]: url }))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [card])

  const assetReferences = useMemo(
    () => availableReferences.map((item) => ({ id: item.id, label: item.label, url: item.dataUrl })),
    [availableReferences],
  )

  const resolveAssetImage = (imageId: string): string | null => {
    const pending = pendingAssets.find((item) => item.prepared.id === imageId)
    if (pending) return pending.url
    if (assetImageUrls[imageId]) return assetImageUrls[imageId]
    if (coverPreview && (pendingCover?.id === imageId || card?.coverImageId === imageId)) return coverPreview
    return references.find((item) => item.id === imageId)?.url ?? null
  }

  /** 槽位不再引用某张图时，清掉待上传项；已保存的槽位私有图标记删除，repo 会保护共享图。 */
  const releaseAssetImage = (imageId: string | null, nextAssets: CharacterAsset[]) => {
    if (!imageId) return
    if (nextAssets.some((item) => item.imageId === imageId)) return

    const pending = pendingAssets.find((item) => item.prepared.id === imageId)
    if (pending) {
      URL.revokeObjectURL(pending.url)
      setPendingAssets((previous) => previous.filter((item) => item.prepared.id !== imageId))
    }
    if (assetOwnedIds.current.has(imageId)) {
      setRemovedAssetImageIds((previous) => (previous.includes(imageId) ? previous : [...previous, imageId]))
    }
  }

  const assetKey = (kind: CharacterAssetKind) => (kind === 'expression' ? 'expressions' : 'poses')

  const handleAssetsChange = (kind: CharacterAssetKind, nextAssets: CharacterAsset[]) => {
    const removed = draft[assetKey(kind)].filter((item) => !nextAssets.some((next) => next.id === item.id))
    for (const item of removed) releaseAssetImage(item.imageId, nextAssets)
    patchDraft(assetKey(kind), nextAssets)
  }

  const handleSetAssetImage = (kind: CharacterAssetKind, assetId: string, imageId: string | null) => {
    const current = draft[assetKey(kind)]
    const asset = current.find((item) => item.id === assetId)
    const next = current.map((item) => (item.id === assetId ? { ...item, imageId } : item))
    if (asset?.imageId && asset.imageId !== imageId) releaseAssetImage(asset.imageId, next)
    patchDraft(assetKey(kind), next)
  }

  const handleAssetUpload = async (kind: CharacterAssetKind, assetId: string, file: File) => {
    setImageError(null)
    setPreparing(true)
    try {
      const prepared = await prepareImageFile(file, { maxEdge: REFERENCE_MAX_EDGE })
      if (!alive.current) return
      const url = URL.createObjectURL(prepared.blob)
      ownedUrlsRef.current.push(url)

      const current = draft[assetKey(kind)]
      const asset = current.find((item) => item.id === assetId)
      const next = current.map((item) => (item.id === assetId ? { ...item, imageId: prepared.id } : item))
      if (asset?.imageId && asset.imageId !== prepared.id) releaseAssetImage(asset.imageId, next)

      setPendingAssets((previous) => [
        ...previous.filter((item) => item.assetId !== assetId),
        { prepared, kind, assetId, url },
      ])
      setAssetImageUrls((previous) => ({ ...previous, [prepared.id]: url }))
      patchDraft(assetKey(kind), next)
    } catch (cause) {
      if (alive.current) setImageError(messageOf(cause))
    } finally {
      if (alive.current) setPreparing(false)
    }
  }

  const updatePersona = (patch: Partial<CharacterPersona>) => {
    setDraft((previous) => ({ ...previous, persona: { ...previous.persona, ...patch } }))
  }

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      for (const url of ownedUrlsRef.current) URL.revokeObjectURL(url)
      ownedUrlsRef.current = []
    }
  }, [])

  const patchDraft = <K extends keyof CharacterDraft>(key: K, value: CharacterDraft[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }))
  }

  const updateColor = (index: number, patch: Partial<CharacterColor>) => {
    setDraft((previous) => ({
      ...previous,
      palette: previous.palette.map((color, current) => (current === index ? { ...color, ...patch } : color)),
    }))
  }

  const addColor = () => {
    setDraft((previous) =>
      previous.palette.length >= MAX_PALETTE
        ? previous
        : {
            ...previous,
            palette: [...previous.palette, { id: crypto.randomUUID(), name: '', role: 'primary', hex: '#FFFFFF' }],
          },
    )
  }

  const removeColor = (index: number) => {
    setDraft((previous) => ({ ...previous, palette: previous.palette.filter((_, current) => current !== index) }))
  }

  const handleCoverFile = async (file: File | null) => {
    if (!file) return

    setImageError(null)
    setPreparing(true)
    try {
      const prepared = await prepareImageFile(file, { maxEdge: REFERENCE_MAX_EDGE })
      if (!alive.current) return
      const url = URL.createObjectURL(prepared.blob)
      ownedUrlsRef.current.push(url)
      const dataUrl = await blobToDataUrl(prepared.blob)
      if (!alive.current) return
      setPendingCover(prepared)
      setCoverPreview(url)
      setCoverDataUrl(dataUrl)
      setCoverMode('replace')
    } catch (cause) {
      if (alive.current) setImageError(messageOf(cause))
    } finally {
      if (alive.current) setPreparing(false)
    }
  }

  const handleReferenceFiles = async (files: File[]) => {
    if (files.length === 0) return

    setImageError(null)
    const room = MAX_REFERENCES - references.length
    if (room <= 0) {
      setImageError(`参考图最多 ${MAX_REFERENCES} 张`)
      return
    }

    setPreparing(true)
    try {
      const preparedList = await Promise.all(
        files.slice(0, room).map((file) => prepareImageFile(file, { maxEdge: REFERENCE_MAX_EDGE })),
      )

      if (!alive.current) return
      const next = await Promise.all(
        preparedList.map(async (prepared) => {
          const url = URL.createObjectURL(prepared.blob)
          ownedUrlsRef.current.push(url)
          return { id: prepared.id, url, dataUrl: await blobToDataUrl(prepared.blob), prepared }
        }),
      )

      if (!alive.current) return
      setReferences((previous) => [...previous, ...next])
    } catch (cause) {
      if (alive.current) setImageError(messageOf(cause))
    } finally {
      if (alive.current) setPreparing(false)
    }
  }

  const handleRemoveCover = () => {
    setPendingCover(null)
    setCoverPreview(null)
    setCoverDataUrl(null)
    setCoverMode('remove')
  }

  const handleRemoveReference = (item: ReferenceItem) => {
    setReferences((previous) => previous.filter((reference) => reference.id !== item.id))
    if (!item.prepared) {
      setRemovedReferenceIds((previous) => (previous.includes(item.id) ? previous : [...previous, item.id]))
    }
  }

  const handleShotResult = (shot: CharacterShot, result: ShotResult) => {
    if (!alive.current) return
    setImageError(null)

    const ownerId = card?.id ?? sessionId
    void saveGeneratedImage(ownerId, result.prepared, shot.id, shot.purpose, sessionId).catch((cause) =>
      console.warn('[角色卡] 生成图落库失败', cause),
    )
    void addGeneration({
      id: crypto.randomUUID(),
      projectId: null,
      characterId: ownerId,
      surface: 'character',
      targetId: shot.id,
      prompt: result.prompt,
      negativePrompt: result.negativePrompt,
      seed: result.seed,
      params: {
        size: shot.size,
        role: shot.role,
        attempts: result.attempts,
        promptMode: shot.promptMode,
        shotSeed: shot.seed,
      },
      status: 'done',
      imageIds: [result.prepared.id],
      score: result.score,
      error: null,
      createdAt: Date.now(),
      elapsedMs: null,
    }).catch((cause) => console.warn('[角色卡] 生成历史写入失败', cause))

    if (shot.role === 'cover') {
      setReferences((previous) => previous.filter((item) => item.shotId !== shot.id))
      setPendingCover(result.prepared)
      setCoverPreview(result.preview)
      setCoverMode('replace')
      // 封面生成后，未选参考图的镜头默认引用它，保证同一张卡里的角色一致。
      setDraft((previous) => ({
        ...previous,
        shots: previous.shots.map((item) =>
          item.promptMode === 'legacy' && item.role !== 'cover' && item.referenceIds.length === 0
            ? { ...item, referenceIds: [result.prepared.id] }
            : item,
        ),
      }))
      void blobToDataUrl(result.prepared.blob).then((dataUrl) => {
        if (alive.current) setCoverDataUrl(dataUrl)
      })
      return
    }

    const replaced = referencesRef.current.filter((item) => item.shotId === shot.id)
    const replacedIds = replaced.map((item) => item.id)
    const withoutShot = referencesRef.current.filter((item) => item.shotId !== shot.id)
    if (withoutShot.length >= MAX_REFERENCES) {
      setImageError(`参考图最多 ${MAX_REFERENCES} 张，先删掉一张再重新生成`)
      return
    }

    if (replacedIds.length > 0) {
      setRemovedReferenceIds((previous) => [...new Set([...previous, ...replacedIds])])
      setDraft((previous) => ({
        ...previous,
        shots: previous.shots.map((item) => ({
          ...item,
          referenceIds: item.referenceIds.map((id) => (replacedIds.includes(id) ? result.prepared.id : id)),
        })),
      }))
    }

    const next = [
      ...withoutShot,
      {
        id: result.prepared.id,
        url: result.preview,
        dataUrl: null,
        prepared: result.prepared,
        shotId: shot.id,
        label: shot.purpose,
      },
    ]
    referencesRef.current = next
    setReferences(next)
    void blobToDataUrl(result.prepared.blob).then((dataUrl) => {
      if (!alive.current) return
      setReferences((previous) =>
        previous.map((item) => (item.id === result.prepared.id ? { ...item, dataUrl } : item)),
      )
    })
  }

  const copyPrompt = async () => {
    if (!prompt) return

    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      pushToast('error', '剪贴板不可用，请手动复制')
    }
  }

  const handleSave = async () => {
    if (savingRef.current || generating || preparing || loadingImages) return
    setShowErrors(true)
    setSaveError(null)
    if (errors.length > 0) {
      setActiveTab(errors.some((error) => /表情|动作/.test(error)) ? 'assets' : 'profile')
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      const saved = await onSave({
        id: card?.id ?? null,
        draft: saveDraft,
        cover: coverMode === 'replace' ? pendingCover : null,
        removeCover: coverMode === 'remove',
        addReferences: references.flatMap((item) =>
          item.prepared ? [{ ...item.prepared, shotId: item.shotId ?? null, label: item.label ?? null }] : [],
        ),
        removeReferenceIds: removedReferenceIds,
        addAssets: pendingAssets.map(({ prepared, kind, assetId }) => ({ ...prepared, kind, assetId })),
        removeAssetImageIds: removedAssetImageIds,
      })
      if (!card) await reassignCharacterImages(sessionId, saved.id)
      if (alive.current) onSaved(saved)
    } catch (cause) {
      if (alive.current) setSaveError(messageOf(cause))
    } finally {
      savingRef.current = false
      if (alive.current) setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={
        confirming
          ? generating
            ? '还有镜头在生成'
            : '放弃这次修改？'
          : card
            ? `编辑角色卡 · ${card.name}`
            : '确认提取的角色卡'
      }
      onClose={requestClose}
      closeDisabled={saving}
      widthClassName="max-w-6xl"
      footer={
        confirming ? (
          <>
            <Button ref={stayButton} data-dialog-initial-focus className="min-h-11" onClick={stay}>
              {generating ? '继续等待' : '继续编辑'}
            </Button>
            <Button variant="danger" className="min-h-11" onClick={discard}>
              {generating ? '停止并离开' : '放弃修改'}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={requestClose} disabled={saving}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleSave()}
              loading={saving}
              disabled={!normalized.name || generating || loadingImages || preparing}
            >
              {generating ? '镜头生成中…' : '保存角色卡'}
            </Button>
          </>
        )
      }
    >
      {confirming && (
        <p role="status" className="text-sm text-ink-2">
          {[...changes, ...(generating ? ['离开将停止剩余镜头，未保存的图片不会写入角色卡'] : [])].join('；')}。
        </p>
      )}
      <fieldset disabled={saving || loadingImages || preparing} hidden={confirming} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="inline-flex rounded-xl border border-line bg-bg/60 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                activeTab === 'profile' ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              设定与参考图
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('assets')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                activeTab === 'assets' ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
              )}
            >
              <Smile className="h-3.5 w-3.5" />
              表情与动作
              <Badge tone="muted">{draft.expressions.length + draft.poses.length}</Badge>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('shots')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                activeTab === 'shots' ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
              )}
            >
              <Camera className="h-3.5 w-3.5" />
              镜头生图
              <Badge tone={generating ? 'accent' : 'muted'}>{draft.shots.length}</Badge>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {importData?.source.url ? (
              <div className="flex items-center gap-2 text-xs text-ink-3">
                <Badge>来源</Badge>
                <span className="max-w-64 truncate text-ink-2">{importData.source.title || importData.source.url}</span>
                <a
                  href={importData.source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:underline"
                >
                  原链接
                </a>
              </div>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setOptimizeOpen(true)}
              disabled={saving || loadingImages || preparing || !textConfigured}
              leftIcon={<Sparkles className="h-3.5 w-3.5" />}
              title={textConfigured ? '用文本模型补全角色设定' : '先在 .env 配置 VITE_TEXT_* 文本端点'}
            >
              AI 优化
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setCalibrateOpen(true)}
              disabled={
                saving ||
                loadingImages ||
                preparing ||
                !textConfigured ||
                !imageConfigured ||
                availableReferences.length === 0
              }
              leftIcon={<Gauge className="h-3.5 w-3.5" />}
              title={calibrateHint}
            >
              试拍校准
            </Button>
          </div>
        </div>

        {saveError ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">{saveError}</p>
        ) : null}

        {imageError ? (
          <p className="rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">{imageError}</p>
        ) : null}

        {showErrors && errors.length > 0 ? (
          <ul className="space-y-1 rounded-xl border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : null}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className={cn(activeTab !== 'profile' && 'hidden')}>
            <div className="space-y-4">
              <section className="grid gap-4 rounded-xl border border-line bg-bg/40 p-4 sm:grid-cols-[112px_minmax(0,1fr)]">
                <div className="space-y-1.5">
                  <div className="relative aspect-[3/4] w-28">
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-line bg-panel text-ink-3 transition-colors hover:border-accent/50 hover:text-ink"
                    >
                      {coverPreview ? (
                        <img src={coverPreview} alt="封面预览" className="h-full w-full object-cover" />
                      ) : (
                        <>
                          <ImagePlus className="h-5 w-5" />
                          <span className="text-[10px]">上传封面</span>
                        </>
                      )}
                    </button>
                    {coverPreview ? (
                      <div className="absolute bottom-1 right-1 flex gap-1">
                        <IconButton
                          size="sm"
                          label="预览封面"
                          onClick={() => openViewer('cover')}
                          className="h-6 w-6 border-transparent bg-scrim/70 text-ink"
                        >
                          <Maximize2 className="h-3 w-3" />
                        </IconButton>
                        <IconButton
                          size="sm"
                          label="移除封面"
                          onClick={handleRemoveCover}
                          className="h-6 w-6 border-transparent bg-scrim/70 text-ink hover:text-danger"
                        >
                          <Trash className="h-3 w-3" />
                        </IconButton>
                      </div>
                    ) : null}
                  </div>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null
                      event.target.value = ''
                      void handleCoverFile(file)
                    }}
                  />
                </div>

                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="角色名称 *" htmlFor="character-name">
                      <Input
                        id="character-name"
                        value={draft.name}
                        onChange={(event) => patchDraft('name', event.target.value)}
                        placeholder="例如：鹅叔"
                        autoComplete="off"
                        data-dialog-initial-focus
                      />
                    </Field>

                    <Field label="物种 / 拟人度" htmlFor="character-species">
                      <Input
                        id="character-species"
                        value={draft.species}
                        onChange={(event) => patchDraft('species', event.target.value)}
                        placeholder="例如：白鹅拟人，双足站立"
                        autoComplete="off"
                      />
                    </Field>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink">
                        锁角参考图{' '}
                        <span className="font-normal text-ink-3">
                          ({loadingImages ? '读取中' : `${references.length}/${MAX_REFERENCES}`})
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => referenceInputRef.current?.click()}
                        disabled={references.length >= MAX_REFERENCES}
                        leftIcon={<Upload className="h-3.5 w-3.5" />}
                      >
                        添加参考图
                      </Button>
                    </div>

                    {loadingImages ? (
                      <div className="flex items-center gap-2 text-xs text-ink-3">
                        <Spinner className="h-3.5 w-3.5" />
                        读取图片…
                      </div>
                    ) : references.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {references.map((item) => (
                          <div
                            key={item.id}
                            className="relative h-16 w-14 overflow-hidden rounded-lg border border-line bg-panel"
                          >
                            <img src={item.url} alt="参考图" className="h-full w-full object-cover" />
                            <button
                              type="button"
                              aria-label="删除参考图"
                              onClick={() => handleRemoveReference(item)}
                              className="absolute right-0.5 top-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded bg-scrim/75 text-ink hover:text-danger"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="预览参考图"
                              onClick={() => openViewer(item.id)}
                              className="absolute bottom-0.5 left-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded bg-scrim/75 text-ink"
                            >
                              <Maximize2 className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-ink-3">上传干净的角色定妆图，或在「镜头生图」直接生成。</p>
                    )}

                    <input
                      ref={referenceInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="hidden"
                      onChange={(event) => {
                        const files = Array.from(event.target.files ?? [])
                        event.target.value = ''
                        void handleReferenceFiles(files)
                      }}
                    />
                  </div>
                </div>
              </section>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="比例与轮廓" htmlFor="character-proportion" hint="头身比、颈长、体型">
                  <Textarea
                    id="character-proportion"
                    value={draft.proportion}
                    onChange={(event) => patchDraft('proportion', event.target.value)}
                    placeholder="例如：头身比 1:3.5，颈长约占身高 1/3"
                    className="min-h-20"
                  />
                </Field>

                <Field label="头脸特征" htmlFor="character-face">
                  <Textarea
                    id="character-face"
                    value={draft.face}
                    onChange={(event) => patchDraft('face', event.target.value)}
                    placeholder="例如：宽扁橙红喙，小圆眼半睁，三撮乱呆毛"
                    className="min-h-20"
                  />
                </Field>

                <Field label="服装结构" htmlFor="character-outfit">
                  <Textarea
                    id="character-outfit"
                    value={draft.outfit}
                    onChange={(event) => patchDraft('outfit', event.target.value)}
                    placeholder="例如：绿色衬衫 #3E8E7E，紫色斜纹领带"
                    className="min-h-20"
                  />
                </Field>

                <Field label="标志物" htmlFor="character-markers" hint="一眼认出的 1-2 个锚点">
                  <Textarea
                    id="character-markers"
                    value={draft.markers}
                    onChange={(event) => patchDraft('markers', event.target.value)}
                    placeholder="例如：紫色指甲、乱呆毛"
                    className="min-h-20"
                  />
                </Field>
              </div>

              <section className="space-y-2.5 rounded-xl border border-line bg-bg/40 p-3.5">
                <div>
                  <p className="text-xs font-medium text-ink">人格与内容边界</p>
                  <p className="mt-0.5 text-[11px] text-ink-3">用于剧本、文案和画面脚本，不进入生图提示词。</p>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="性格" htmlFor="character-persona-personality">
                    <Textarea
                      id="character-persona-personality"
                      value={draft.persona.personality}
                      onChange={(event) => updatePersona({ personality: event.target.value })}
                      placeholder="例如：嘴硬心软，遇事先叹气再解决"
                      className="min-h-20"
                    />
                  </Field>

                  <Field label="语气 / 说话方式" htmlFor="character-persona-voice">
                    <Textarea
                      id="character-persona-voice"
                      value={draft.persona.voice}
                      onChange={(event) => updatePersona({ voice: event.target.value })}
                      placeholder="例如：短句，反问多，口头禅是「随你」"
                      className="min-h-20"
                    />
                  </Field>

                  <div className="sm:col-span-2">
                    <Field label="身份与世界观" htmlFor="character-persona-background">
                      <Textarea
                        id="character-persona-background"
                        value={draft.persona.background}
                        onChange={(event) => updatePersona({ background: event.target.value })}
                        placeholder="例如：在旧城开了一间只在傍晚营业的小店"
                        className="min-h-20"
                      />
                    </Field>
                  </div>

                  <div className="sm:col-span-2">
                    <Field label="内容边界（一行一条）" htmlFor="character-persona-boundaries">
                      <Textarea
                        id="character-persona-boundaries"
                        value={draft.persona.boundaries.join('\n')}
                        onChange={(event) => updatePersona({ boundaries: event.target.value.split('\n') })}
                        placeholder={'不卖萌\n不灌鸡汤\n不主动说教'}
                        className="min-h-20"
                      />
                    </Field>
                  </div>
                </div>
              </section>

              <section className="space-y-2.5 rounded-xl border border-line bg-bg/40 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-ink">精确色板（Hex）</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={addColor}
                    disabled={draft.palette.length >= MAX_PALETTE}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    添加颜色
                  </Button>
                </div>

                {draft.palette.length === 0 ? (
                  <p className="text-xs text-ink-3">添加角色主色 hex，避免每次生图偏色。</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {draft.palette.map((color, index) => (
                      <div key={color.id} className="flex flex-wrap items-center gap-2">
                        <Select
                          value={color.role}
                          onChange={(event) =>
                            updateColor(index, { role: event.target.value as CharacterColor['role'] })
                          }
                          aria-label={`${color.name || '配色'} 角色`}
                          className="h-8 w-16 text-xs"
                        >
                          {Object.entries(CHARACTER_COLOR_ROLE_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </Select>
                        <input
                          type="color"
                          aria-label={`${color.name || '配色'} ${index + 1}`}
                          value={colorValue(color.hex)}
                          onChange={(event) => updateColor(index, { hex: event.target.value })}
                          className="h-8 w-9 shrink-0 cursor-pointer rounded-lg border border-line bg-panel p-0.5"
                        />
                        <Input
                          value={color.name}
                          onChange={(event) => updateColor(index, { name: event.target.value })}
                          placeholder="部位"
                          className="h-8 min-w-20 flex-1 text-xs"
                        />
                        <Input
                          value={color.hex}
                          onChange={(event) => updateColor(index, { hex: event.target.value })}
                          placeholder="#F5F2EA"
                          className="h-8 w-24 font-mono text-xs"
                          spellCheck={false}
                        />
                        <IconButton
                          size="sm"
                          label="删除配色"
                          onClick={() => removeColor(index)}
                          className="shrink-0 hover:text-danger"
                        >
                          <X className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="线条语言" htmlFor="character-line">
                  <Input
                    id="character-line"
                    value={draft.lineStyle}
                    onChange={(event) => patchDraft('lineStyle', event.target.value)}
                    placeholder="例如：断续墨线、边缘毛糙"
                  />
                </Field>

                <Field label="标签" htmlFor="character-tags" hint="逗号分隔">
                  <Input
                    id="character-tags"
                    value={draft.tags.join('，')}
                    onChange={(event) => patchDraft('tags', event.target.value.split(/[,，]/))}
                    placeholder="例如：拟人，鹅，情感漫画"
                    autoComplete="off"
                  />
                </Field>
              </div>

              <Field label="出图画风" htmlFor="character-style" hint="跟随角色卡拼进生图提示词">
                <Textarea
                  id="character-style"
                  value={draft.style}
                  onChange={(event) => patchDraft('style', event.target.value)}
                  placeholder="例如：手绘墨水线稿，断续墨边，马克笔平涂，米白纸张颗粒，白底"
                  className="min-h-18"
                />
              </Field>

              <details className="rounded-xl border border-line bg-bg/40 px-3.5 py-2.5">
                <summary className="cursor-pointer text-xs font-medium text-ink-2">
                  进阶约束（禁改项 / 可变项 / 备注）
                </summary>
                <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
                  <Field label="禁改项（一行一条）" htmlFor="character-locks">
                    <Textarea
                      id="character-locks"
                      value={draft.locks.join('\n')}
                      onChange={(event) => patchDraft('locks', event.target.value.split('\n'))}
                      placeholder={'颈长\n喙形\n紫指甲'}
                      className="min-h-20"
                    />
                  </Field>

                  <Field label="可变项" htmlFor="character-flexible">
                    <Textarea
                      id="character-flexible"
                      value={draft.flexible}
                      onChange={(event) => patchDraft('flexible', event.target.value)}
                      placeholder="例如：表情、姿势、手里道具"
                      className="min-h-20"
                    />
                  </Field>

                  <div className="sm:col-span-2">
                    <Field label="表演规则" htmlFor="character-acting">
                      <Textarea
                        id="character-acting"
                        value={draft.acting}
                        onChange={(event) => patchDraft('acting', event.target.value)}
                        placeholder="例如：脸保持丧萌；身体允许夸张；先定情境和道具，再定重心和手；手要露出并抓住道具；不要站桩"
                        className="min-h-20"
                      />
                    </Field>
                  </div>

                  <div className="sm:col-span-2">
                    <Field label="备注" htmlFor="character-notes">
                      <Input
                        id="character-notes"
                        value={draft.notes}
                        onChange={(event) => patchDraft('notes', event.target.value)}
                        placeholder="使用注意事项"
                        autoComplete="off"
                      />
                    </Field>
                  </div>
                </div>
              </details>
            </div>
          </div>

          <div className={cn(activeTab !== 'assets' && 'hidden')}>
            <div className="space-y-4">
              <p className="text-xs text-ink-3">
                表情和动作都有稳定 id、一句描述和可选参考图。id 改名不变，后续剧本可以按 id 引用。
              </p>
              <CharacterAssetEditor
                kind="expression"
                assets={draft.expressions}
                references={assetReferences}
                resolveImage={resolveAssetImage}
                disabled={saving || loadingImages || preparing}
                onChange={(next) => handleAssetsChange('expression', next)}
                onUpload={(assetId, file) => handleAssetUpload('expression', assetId, file)}
                onSetImage={(assetId, imageId) => handleSetAssetImage('expression', assetId, imageId)}
              />
              <CharacterAssetEditor
                kind="pose"
                assets={draft.poses}
                references={assetReferences}
                resolveImage={resolveAssetImage}
                disabled={saving || loadingImages || preparing}
                onChange={(next) => handleAssetsChange('pose', next)}
                onUpload={(assetId, file) => handleAssetUpload('pose', assetId, file)}
                onSetImage={(assetId, imageId) => handleSetAssetImage('pose', assetId, imageId)}
              />
            </div>
          </div>

          <div className={cn(activeTab !== 'shots' && 'hidden')}>
            <GenerationPanel
              draft={normalized}
              shots={draft.shots}
              generationOptions={draft.generation}
              availableReferences={availableReferences}
              onShotsChange={(shots) => patchDraft('shots', shots)}
              onGenerationChange={(patch) =>
                setDraft((previous) => ({ ...previous, generation: { ...previous.generation, ...patch } }))
              }
              onResult={handleShotResult}
              onRunningChange={setGenerating}
              stopRef={stopGeneration}
              onViewerChange={markViewer}
            />
          </div>

          <aside className="space-y-2.5 rounded-xl border border-line bg-bg/60 p-3.5 lg:sticky lg:top-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">合成提示词</p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void copyPrompt()}
                disabled={!prompt}
                leftIcon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              >
                {copied ? '已复制' : '复制'}
              </Button>
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-ink-2">
              {prompt || '填写角色名称与设定后自动生成预览…'}
            </pre>
          </aside>
        </div>
      </fieldset>

      {optimizeOpen ? (
        <OptimizeCardDialog
          draft={normalized}
          references={availableReferences.map((item) => ({
            id: item.id,
            label: item.label,
            dataUrl: item.dataUrl,
          }))}
          onApply={(patch: CharacterOptimizePatch) => {
            setDraft((previous) => ({ ...previous, ...patch }))
          }}
          onClose={() => setOptimizeOpen(false)}
        />
      ) : null}

      {calibrateOpen ? (
        <CalibrateDialog
          draft={normalized}
          references={availableReferences.map((item) => ({
            id: item.id,
            label: item.label,
            dataUrl: item.dataUrl,
          }))}
          onApply={(next: CharacterDraft) => {
            setDraft(next)
          }}
          onClose={() => setCalibrateOpen(false)}
        />
      ) : null}
    </Modal>
  )
}
