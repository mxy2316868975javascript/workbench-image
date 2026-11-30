import { Check, Copy, ImagePlus, Plus, Trash, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Button, Field, IconButton, Input, Modal, Spinner, Textarea } from '@/components/ui'
import {
  appendSourceNote,
  buildImagePrompt,
  type CharacterCard,
  type CharacterColor,
  type CharacterDraft,
  type CharacterImport,
  type CharacterImportShot,
  draftFromCard,
  getCharacterImage,
  MAX_PALETTE,
  MAX_REFERENCES,
  normalizeDraft,
  type PreparedImage,
  type SaveCharacterInput,
  validateDraft,
} from '@/lib/characters'
import { messageOf } from '@/lib/errors'
import { prepareImageFile } from '@/lib/image-file'
import { useAppStore } from '@/store/appStore'
import type { ShotResult } from '../useShotGeneration'
import { GenerationPanel } from './GenerationPanel'

const HEX_PATTERN = /^#[0-9a-f]{6}$/i

interface ReferenceItem {
  id: string
  url: string
  /** 新选的文件；existing 图为 null */
  prepared: PreparedImage | null
  /** 生成结果对应的镜头 id，用于重新生成时替换 */
  shotId?: string
}

interface CharacterEditorProps {
  card: CharacterCard | null
  importData?: CharacterImport | null
  onSave: (input: SaveCharacterInput) => Promise<CharacterCard>
  onSaved: (card: CharacterCard) => void
  onClose: () => void
}

function colorValue(hex: string): string {
  return HEX_PATTERN.test(hex) ? hex : '#FFFFFF'
}

export function CharacterEditor({ card, importData, onSave, onSaved, onClose }: CharacterEditorProps) {
  const pushToast = useAppStore((state) => state.pushToast)

  const [draft, setDraft] = useState<CharacterDraft>(() => importData?.character ?? draftFromCard(card))
  const [coverPreview, setCoverPreview] = useState<string | null>(null)
  const [coverMode, setCoverMode] = useState<'keep' | 'remove' | 'replace'>('keep')
  const [pendingCover, setPendingCover] = useState<PreparedImage | null>(null)
  const [references, setReferences] = useState<ReferenceItem[]>([])
  const [removedReferenceIds, setRemovedReferenceIds] = useState<string[]>([])
  const [loadingImages, setLoadingImages] = useState(Boolean(card?.coverImageId || card?.referenceImageIds.length))
  const [imageError, setImageError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [copied, setCopied] = useState(false)

  const ownedUrlsRef = useRef<string[]>([])
  const coverInputRef = useRef<HTMLInputElement | null>(null)
  const referenceInputRef = useRef<HTMLInputElement | null>(null)

  const normalized = useMemo(() => normalizeDraft(draft), [draft])
  const errors = useMemo(() => validateDraft(normalized, references.length), [normalized, references.length])
  const prompt = useMemo(() => buildImagePrompt(normalized, ''), [normalized])
  const saveDraft = useMemo(
    () =>
      importData?.source.url
        ? { ...normalized, notes: appendSourceNote(normalized.notes, importData.source) }
        : normalized,
    [importData, normalized],
  )

  const referencesRef = useRef(references)
  referencesRef.current = references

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
        if (image) {
          const url = URL.createObjectURL(image.blob)
          ownedUrlsRef.current.push(url)
          if (!cancelled) setCoverPreview(url)
        }
      }

      for (const id of card.referenceImageIds) {
        const image = await getCharacterImage(id)
        if (!image) continue

        const url = URL.createObjectURL(image.blob)
        ownedUrlsRef.current.push(url)
        items.push({ id, url, prepared: null })
      }

      if (!cancelled) {
        setReferences(items)
        setLoadingImages(false)
      }
    }

    void loadImages()
    return () => {
      cancelled = true
    }
  }, [card])

  useEffect(() => {
    return () => {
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
        : { ...previous, palette: [...previous.palette, { id: crypto.randomUUID(), name: '', hex: '#FFFFFF' }] },
    )
  }

  const removeColor = (index: number) => {
    setDraft((previous) => ({ ...previous, palette: previous.palette.filter((_, current) => current !== index) }))
  }

  const handleCoverFile = async (file: File | null) => {
    if (!file) return

    setImageError(null)
    try {
      const prepared = await prepareImageFile(file)
      const url = URL.createObjectURL(prepared.blob)
      ownedUrlsRef.current.push(url)
      setPendingCover(prepared)
      setCoverPreview(url)
      setCoverMode('replace')
    } catch (cause) {
      setImageError(messageOf(cause))
    }
  }

  const handleReferenceFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return

    setImageError(null)
    const room = MAX_REFERENCES - references.length
    if (room <= 0) {
      setImageError(`参考图最多 ${MAX_REFERENCES} 张`)
      return
    }

    try {
      const preparedList = await Promise.all(
        Array.from(files)
          .slice(0, room)
          .map((file) => prepareImageFile(file)),
      )

      const next = preparedList.map((prepared) => {
        const url = URL.createObjectURL(prepared.blob)
        ownedUrlsRef.current.push(url)
        return { id: prepared.id, url, prepared }
      })

      setReferences((previous) => [...previous, ...next])
    } catch (cause) {
      setImageError(messageOf(cause))
    }
  }

  const handleRemoveCover = () => {
    setPendingCover(null)
    setCoverPreview(null)
    setCoverMode('remove')
  }

  const handleRemoveReference = (item: ReferenceItem) => {
    setReferences((previous) => previous.filter((reference) => reference.id !== item.id))
    if (!item.prepared) {
      setRemovedReferenceIds((previous) => (previous.includes(item.id) ? previous : [...previous, item.id]))
    }
  }

  const handleShotResult = (shot: CharacterImportShot, result: ShotResult) => {
    setImageError(null)

    if (shot.role === 'cover') {
      setReferences((previous) => previous.filter((item) => item.shotId !== shot.id))
      setPendingCover(result.prepared)
      setCoverPreview(result.preview)
      setCoverMode('replace')
      return
    }

    const withoutShot = referencesRef.current.filter((item) => item.shotId !== shot.id)
    if (withoutShot.length >= MAX_REFERENCES) {
      setImageError(`参考图最多 ${MAX_REFERENCES} 张，先删掉一张再重新生成`)
      return
    }

    setReferences([
      ...withoutShot,
      { id: result.prepared.id, url: result.preview, prepared: result.prepared, shotId: shot.id },
    ])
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
    setShowErrors(true)
    setSaveError(null)
    if (errors.length > 0) return

    setSaving(true)
    try {
      const saved = await onSave({
        id: card?.id ?? null,
        draft: saveDraft,
        cover: coverMode === 'replace' ? pendingCover : null,
        removeCover: coverMode === 'remove',
        addReferences: references.flatMap((item) => (item.prepared ? [item.prepared] : [])),
        removeReferenceIds: removedReferenceIds,
      })
      onSaved(saved)
    } catch (cause) {
      setSaveError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={card ? `编辑角色卡 · ${card.name}` : importData ? '确认分析结果' : '新建角色卡'}
      description="只写角色固有设定和画风；场景、镜头交给出图面板。"
      onClose={onClose}
      widthClassName="max-w-5xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSave()}
            loading={saving}
            disabled={!normalized.name || generating}
          >
            {generating ? '生成中…' : '保存'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {saveError ? (
          <p className="rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
            {saveError}
          </p>
        ) : null}

        {imageError ? (
          <p className="rounded-lg border border-line bg-warn-soft px-3 py-2 text-[11px] leading-5 text-warn">
            {imageError}
          </p>
        ) : null}

        {showErrors && errors.length > 0 ? (
          <ul className="space-y-1 rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : null}

        {importData?.source.url ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-subtle/30 px-3 py-2 text-[11px] text-ink-3">
            <Badge>分析来源</Badge>
            <span className="max-w-xl truncate text-ink-2">{importData.source.title || importData.source.url}</span>
            {importData.source.author ? <span>@{importData.source.author}</span> : null}
            <a href={importData.source.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              打开链接
            </a>
          </div>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="名称 *" htmlFor="character-name" hint="1 到 40 字">
                <Input
                  id="character-name"
                  value={draft.name}
                  onChange={(event) => patchDraft('name', event.target.value)}
                  placeholder="例如：鹅叔"
                  autoComplete="off"
                  autoFocus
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
            </div>

            <section className="space-y-2 rounded-lg border border-line bg-subtle/30 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-ink">配色</p>
                  <p className="text-[11px] text-ink-3">写 hex，不写“绿色”这类模糊词</p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={addColor}
                  disabled={draft.palette.length >= MAX_PALETTE}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  加一组
                </Button>
              </div>

              {draft.palette.length === 0 ? (
                <p className="text-[11px] text-ink-3">还没有配色，至少加一组主体色。</p>
              ) : (
                <div className="space-y-2">
                  {draft.palette.map((color, index) => (
                    <div key={color.id} className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label={`${color.name || '配色'} ${index + 1}`}
                        value={colorValue(color.hex)}
                        onChange={(event) => updateColor(index, { hex: event.target.value })}
                        className="h-8 w-9 shrink-0 cursor-pointer rounded border border-line bg-panel p-0.5"
                      />
                      <Input
                        value={color.name}
                        onChange={(event) => updateColor(index, { name: event.target.value })}
                        placeholder="用途，如 主体"
                        className="flex-1"
                      />
                      <Input
                        value={color.hex}
                        onChange={(event) => updateColor(index, { hex: event.target.value })}
                        placeholder="#F5F2EA"
                        className="w-28 font-mono"
                        spellCheck={false}
                      />
                      <IconButton
                        size="sm"
                        label="删除配色"
                        onClick={() => removeColor(index)}
                        className="shrink-0 text-ink-3 hover:text-danger"
                      >
                        <X className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="服装结构" htmlFor="character-outfit">
                <Textarea
                  id="character-outfit"
                  value={draft.outfit}
                  onChange={(event) => patchDraft('outfit', event.target.value)}
                  placeholder="例如：绿色衬衫 #3E8E7E，紫色斜纹领带"
                  className="min-h-20"
                />
              </Field>

              <Field label="标志物" htmlFor="character-markers" hint="一眼认出的 1 到 2 个锚点">
                <Textarea
                  id="character-markers"
                  value={draft.markers}
                  onChange={(event) => patchDraft('markers', event.target.value)}
                  placeholder="例如：紫色指甲、乱呆毛"
                  className="min-h-20"
                />
              </Field>
            </div>

            <Field label="线条语言" htmlFor="character-line" hint="只写笔触特征；整张图的画风写在下面">
              <Input
                id="character-line"
                value={draft.lineStyle}
                onChange={(event) => patchDraft('lineStyle', event.target.value)}
                placeholder="例如：断续墨线、边缘毛糙，马克笔平涂带纸纹"
              />
            </Field>

            <Field label="出图画风" htmlFor="character-style" hint="只用于生图，跟着角色卡保存，不进入角色卡正文">
              <Textarea
                id="character-style"
                value={draft.style}
                onChange={(event) => patchDraft('style', event.target.value)}
                placeholder="例如：手绘墨水线稿，断续墨边，马克笔平涂，米白纸张颗粒，白底"
                className="min-h-20"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="禁改项" htmlFor="character-locks" hint="一行一条，最多 8 条">
                <Textarea
                  id="character-locks"
                  value={draft.locks.join('\n')}
                  onChange={(event) => patchDraft('locks', event.target.value.split('\n'))}
                  placeholder={'颈长\n喙形\n紫指甲'}
                  className="min-h-24"
                />
              </Field>

              <Field label="可变项" htmlFor="character-flexible" hint="允许模型自由发挥的部分">
                <Textarea
                  id="character-flexible"
                  value={draft.flexible}
                  onChange={(event) => patchDraft('flexible', event.target.value)}
                  placeholder="例如：表情、姿势、手里道具"
                  className="min-h-24"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="标签" htmlFor="character-tags" hint="逗号分隔，最多 12 个">
                <Input
                  id="character-tags"
                  value={draft.tags.join('，')}
                  onChange={(event) => patchDraft('tags', event.target.value.split(/[,，]/))}
                  placeholder="例如：拟人，鹅，情感漫画"
                  autoComplete="off"
                />
              </Field>

              <Field label="备注" htmlFor="character-notes">
                <Input
                  id="character-notes"
                  value={draft.notes}
                  onChange={(event) => patchDraft('notes', event.target.value)}
                  placeholder="使用时的注意事项"
                  autoComplete="off"
                />
              </Field>
            </div>

            <section className="space-y-3 rounded-lg border border-line bg-subtle/30 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-ink">封面</p>
                  <p className="text-[11px] text-ink-3">建议 3:4；落库前会压到长边 1024</p>
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => coverInputRef.current?.click()}
                    leftIcon={<Upload className="h-3.5 w-3.5" />}
                  >
                    {coverPreview ? '更换' : '上传'}
                  </Button>
                  {coverPreview ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={handleRemoveCover}
                      leftIcon={<Trash className="h-3.5 w-3.5" />}
                    >
                      移除
                    </Button>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="flex aspect-[3/4] w-full max-w-32 items-center justify-center overflow-hidden rounded-lg border border-dashed border-line bg-panel text-ink-3 transition-colors hover:bg-hover"
              >
                {coverPreview ? (
                  <img src={coverPreview} alt="封面预览" className="h-full w-full object-cover" />
                ) : (
                  <ImagePlus className="h-5 w-5" />
                )}
              </button>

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

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <div>
                  <p className="text-xs font-medium text-ink">参考图</p>
                  <p className="text-[11px] text-ink-3">
                    最多 {MAX_REFERENCES} 张，后续生成时用来锁角色
                    {loadingImages ? ' · 加载中' : ` · ${references.length} / ${MAX_REFERENCES}`}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => referenceInputRef.current?.click()}
                  disabled={references.length >= MAX_REFERENCES}
                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                >
                  添加
                </Button>
              </div>

              {loadingImages ? (
                <div className="flex items-center gap-2 text-[11px] text-ink-3">
                  <Spinner className="h-3.5 w-3.5" />
                  正在读取本地图片
                </div>
              ) : null}

              {references.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {references.map((item) => (
                    <div
                      key={item.id}
                      className="relative aspect-[3/4] overflow-hidden rounded-lg border border-line bg-panel"
                    >
                      <img src={item.url} alt="参考图" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        aria-label="删除参考图"
                        onClick={() => handleRemoveReference(item)}
                        className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded bg-scrim/60 text-on-accent transition-colors hover:bg-scrim/80"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              <input
                ref={referenceInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(event) => {
                  const files = event.target.files
                  event.target.value = ''
                  void handleReferenceFiles(files)
                }}
              />
            </section>
          </div>

          <aside className="space-y-2 self-start rounded-xl border border-line bg-subtle/30 p-3 lg:sticky lg:top-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-ink">提示词预览</p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void copyPrompt()}
                disabled={!prompt}
                leftIcon={
                  copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                }
              >
                {copied ? '已复制' : '复制'}
              </Button>
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-ink-2">
              {prompt || '填写字段后自动生成'}
            </pre>
            <p className="border-t border-line pt-2 text-[11px] leading-4 text-ink-3">
              画风跟着角色卡保存；场景和镜头在下方出图面板里追加。换角色时只替换这一块。
            </p>
          </aside>
        </div>

        {importData && importData.shots.length > 0 ? (
          <GenerationPanel
            draft={normalized}
            initialShots={importData.shots}
            onResult={handleShotResult}
            onRunningChange={setGenerating}
          />
        ) : null}
      </div>
    </Modal>
  )
}
