import { ImagePlus, Maximize2, Trash2 } from 'lucide-react'
import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useImageViewer } from '@/components/image-viewer'
import { Button, Field, IconButton, Select, Textarea } from '@/components/ui'
import {
  buildCharacterPrompt,
  getCharacterImage,
  listCharacters,
  type CharacterCard as StoredCharacter,
} from '@/lib/characters'
import type { ComicCharacter } from '@/lib/comic'
import { previewCharacterImport, type ReferenceChoice } from '@/lib/comicCharacterImport'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl, fileToDataUrl } from '@/lib/image-data'
import type { ImageReferenceMode } from '@/lib/openai'

interface ComicCharacterCardProps {
  character: ComicCharacter
  refMode: ImageReferenceMode
  onChange: (patch: Partial<ComicCharacter>) => void
}

export function ComicCharacterCard({ character, onChange }: ComicCharacterCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const viewer = useImageViewer()
  const [error, setError] = useState<string | null>(null)
  const [library, setLibrary] = useState<StoredCharacter[]>([])
  const [importing, setImporting] = useState(false)
  const [selected, setSelected] = useState('')
  const [source, setSource] = useState<ComicCharacter | null>(null)
  const [choice, setChoice] = useState<ReferenceChoice>('auto')
  const request = useRef(0)
  const upload = useRef(0)
  const patch = source ? previewCharacterImport(character, source, choice) : {}
  const differences = [
    patch.description !== undefined && '替换角色描述',
    patch.style !== undefined && '替换画风',
    patch.referenceDataUrl !== undefined &&
      (patch.referenceDataUrl ? (character.referenceDataUrl ? '替换参考图' : '添加参考图') : '移除参考图'),
  ].filter(Boolean)

  useEffect(() => {
    let cancelled = false
    listCharacters()
      .then((cards) => {
        if (!cancelled) setLibrary(cards)
      })
      .catch((loadError) => {
        if (!cancelled) setError(messageOf(loadError))
      })
    return () => {
      cancelled = true
      request.current++
      upload.current++
    }
  }, [])

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const token = ++upload.current
    setError(null)
    try {
      const dataUrl = await fileToDataUrl(file)
      if (token === upload.current) onChange({ referenceDataUrl: dataUrl })
    } catch (uploadError) {
      if (token === upload.current) setError(messageOf(uploadError))
    }
  }

  const handleImport = async (id: string) => {
    const token = ++request.current
    setSelected(id)
    setSource(null)
    setChoice('auto')
    setError(null)
    setImporting(Boolean(id))
    const card = library.find((item) => item.id === id)
    if (!card) return

    try {
      const description = buildCharacterPrompt(card)
      const imageId = card.referenceImageIds[0] ?? card.coverImageId
      let referenceDataUrl: string | null = null

      if (imageId) {
        const image = await getCharacterImage(imageId)
        if (image) referenceDataUrl = await blobToDataUrl(image.blob)
      }

      if (token === request.current) setSource({ description, style: card.style, referenceDataUrl })
    } catch (importError) {
      if (token === request.current) setError(messageOf(importError))
    } finally {
      if (token === request.current) setImporting(false)
    }
  }

  return (
    <div className="space-y-3.5 rounded-xl border border-line bg-bg/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">角色设定与参考图</span>
        {library.length > 0 ? (
          <div className="w-48">
            <Select
              className="h-8 text-xs"
              aria-label="从角色卡导入"
              value={selected}
              onChange={(event) => {
                void handleImport(event.target.value)
              }}
            >
              <option value="">{importing ? '导入中…' : `从角色卡载入 (${library.length})`}</option>
              {library.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                  {card.archived === 1 ? '（归档）' : ''}
                </option>
              ))}
            </Select>
          </div>
        ) : (
          <Link to="/characters" className="text-xs text-accent hover:underline">
            去角色库提取 →
          </Link>
        )}
      </div>

      {importing ? (
        <p role="status" className="text-xs text-ink-2">
          正在读取角色卡…
        </p>
      ) : null}
      {source && (differences.length > 0 || character.referenceDataUrl || source.referenceDataUrl) ? (
        <section aria-label="载入预览" className="space-y-2 rounded-xl border border-line p-3 text-xs text-ink-2">
          <p role="status">
            {differences.length ? differences.join('；') : '没有改动'}。
            {!source.referenceDataUrl && '所选角色没有参考图。'}
            {character.referenceDataUrl && patch.referenceDataUrl === undefined && '保留现有参考图。'}
          </p>
          {(character.referenceDataUrl || source.referenceDataUrl) && (
            <Select
              aria-label="导入时的参考图处理"
              value={choice}
              onChange={(event) => setChoice(event.target.value as ReferenceChoice)}
            >
              <option value="auto">{character.referenceDataUrl ? '保留现有参考图' : '使用角色卡参考图'}</option>
              {source.referenceDataUrl &&
                character.referenceDataUrl &&
                source.referenceDataUrl !== character.referenceDataUrl && (
                  <option value="replace">使用角色卡参考图</option>
                )}
              {character.referenceDataUrl ? (
                <option value="remove">移除现有参考图</option>
              ) : (
                <option value="keep">不载入参考图</option>
              )}
            </Select>
          )}
          <div className="flex gap-2">
            <Button className="min-h-11" variant="ghost" onClick={() => void handleImport('')}>
              取消
            </Button>
            {differences.length > 0 && (
              <Button
                className="min-h-11"
                onClick={() => {
                  if ('referenceDataUrl' in patch) upload.current++
                  onChange(patch)
                  void handleImport('')
                }}
              >
                应用角色
              </Button>
            )}
          </div>
        </section>
      ) : null}

      <div className="flex items-center gap-3">
        {character.referenceDataUrl ? (
          <div className="relative shrink-0">
            <img
              src={character.referenceDataUrl}
              alt="角色参考图"
              className="h-18 w-18 rounded-xl border border-line object-cover"
            />
            <div className="absolute bottom-1 right-1">
              <IconButton
                size="sm"
                label="预览参考图"
                className="h-6 w-6 border-transparent bg-scrim/75 text-ink"
                onClick={() =>
                  viewer.open(
                    [
                      {
                        id: 'comic-character-reference',
                        src: character.referenceDataUrl as string,
                        title: '角色参考图',
                        alt: '角色参考图',
                        downloadName: '角色参考图',
                      },
                    ],
                    0,
                  )
                }
              >
                <Maximize2 className="h-3 w-3" />
              </IconButton>
            </div>
            <IconButton
              size="sm"
              label="移除参考图"
              className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-panel hover:text-danger"
              onClick={() => {
                upload.current++
                onChange({ referenceDataUrl: null })
              }}
            >
              <Trash2 className="h-2.5 w-2.5" />
            </IconButton>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-18 w-18 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-ink-3 transition-colors hover:border-accent/50 hover:text-ink"
          >
            <ImagePlus className="h-4 w-4" />
            <span className="text-[10px]">参考图</span>
          </button>
        )}

        <div className="space-y-1">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => inputRef.current?.click()}
            leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
          >
            {character.referenceDataUrl ? '更换参考图' : '上传参考图'}
          </Button>
          <p className="text-[11px] text-ink-3">锁定角色长相与配色（PNG/JPEG/WebP）</p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleFile}
        />
      </div>

      {error ? <p className="text-xs text-danger">{error}</p> : null}

      <Field label="角色描述" htmlFor="comic-character-description">
        <Textarea
          id="comic-character-description"
          className="min-h-20 text-xs leading-5"
          value={character.description}
          onChange={(event) => onChange({ description: event.target.value })}
          placeholder="白色鹅，橘色喙；男生穿青绿色衬衫和紫色领带…"
        />
      </Field>

      <Field label="画面画风" htmlFor="comic-character-style">
        <Textarea
          id="comic-character-style"
          className="min-h-16 text-xs leading-5"
          value={character.style}
          onChange={(event) => onChange({ style: event.target.value })}
          placeholder="手绘情感漫画，彩色铅笔和水彩质感，奶油色背景，粗黑描边…"
        />
      </Field>
    </div>
  )
}
