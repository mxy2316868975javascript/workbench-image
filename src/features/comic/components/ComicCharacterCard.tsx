import { ImagePlus, Trash2 } from 'lucide-react'
import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Field, IconButton, Input, Select, Textarea } from '@/components/ui'
import {
  buildCharacterPrompt,
  getCharacterImage,
  listCharacters,
  type CharacterCard as StoredCharacter,
} from '@/lib/characters'
import type { ComicCharacter } from '@/lib/comic'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl, fileToDataUrl } from '@/lib/image-data'
import type { ImageReferenceMode } from '@/lib/openai'

interface ComicCharacterCardProps {
  character: ComicCharacter
  refMode: ImageReferenceMode
  onChange: (patch: Partial<ComicCharacter>) => void
}

export function ComicCharacterCard({ character, refMode, onChange }: ComicCharacterCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [library, setLibrary] = useState<StoredCharacter[]>([])
  const [importing, setImporting] = useState(false)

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
    }
  }, [])

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setError(null)
    try {
      const dataUrl = await fileToDataUrl(file)
      onChange({ referenceDataUrl: dataUrl })
    } catch (uploadError) {
      setError(messageOf(uploadError))
    }
  }

  const handleImport = async (id: string) => {
    const card = library.find((item) => item.id === id)
    if (!card) return

    setImporting(true)
    setError(null)
    try {
      const description = buildCharacterPrompt(card)
      const imageId = card.referenceImageIds[0] ?? card.coverImageId
      let referenceDataUrl: string | null = null

      if (imageId) {
        const image = await getCharacterImage(imageId)
        if (image) referenceDataUrl = await blobToDataUrl(image.blob)
      }

      onChange({ description, referenceDataUrl })
    } catch (importError) {
      setError(messageOf(importError))
    } finally {
      setImporting(false)
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-line bg-panel p-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">角色与画风</h2>
          <Badge tone={character.referenceDataUrl ? 'success' : 'muted'}>
            {character.referenceDataUrl ? '参考图已就绪' : '无参考图'}
          </Badge>
        </div>
        <p className="text-[11px] leading-5 text-ink-3">
          这段会拼进每一格的 prompt。参考图走 {refMode === 'edits' ? '/images/edits' : 'JSON image 数组'}
          ，建议用干净的角色定妆图。
        </p>
      </header>

      <div className="rounded-lg border border-line bg-subtle/30 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-ink">从角色卡导入</p>
          <Badge>{library.length} 个</Badge>
        </div>

        {library.length > 0 ? (
          <Select
            className="mt-2 h-8"
            aria-label="从角色卡导入"
            value=""
            disabled={importing}
            onChange={(event) => {
              if (event.target.value) void handleImport(event.target.value)
            }}
          >
            <option value="">{importing ? '导入中…' : '选择角色…'}</option>
            {library.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
                {card.archived === 1 ? '（归档）' : ''}
              </option>
            ))}
          </Select>
        ) : (
          <p className="mt-1 text-[11px] leading-4 text-ink-3">
            角色卡里还没有角色。
            <Link to="/characters" className="text-accent hover:underline">
              去创建
            </Link>
          </p>
        )}

        <p className="mt-1 text-[11px] leading-4 text-ink-3">导入会覆盖角色设定和参考图，不会反向修改角色卡。</p>
      </div>

      <Field label="角色设定" htmlFor="comic-character-description">
        <Textarea
          id="comic-character-description"
          className="min-h-24 text-xs leading-5"
          value={character.description}
          onChange={(event) => onChange({ description: event.target.value })}
          placeholder="白色鹅，橘色喙；男生穿青绿色衬衫和紫色领带；女生戴粉色蝴蝶结…"
        />
      </Field>

      <Field label="画风" htmlFor="comic-character-style">
        <Textarea
          id="comic-character-style"
          className="min-h-20 text-xs leading-5"
          value={character.style}
          onChange={(event) => onChange({ style: event.target.value })}
          placeholder="手绘情感漫画，彩色铅笔和水彩质感，奶油色背景，粗黑描边…"
        />
      </Field>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-ink">角色参考图</p>
          <span className="text-[11px] text-ink-3">PNG / JPEG / WebP</span>
        </div>

        <div className="flex items-center gap-3">
          {character.referenceDataUrl ? (
            <div className="relative">
              <img
                src={character.referenceDataUrl}
                alt="角色参考图"
                className="h-20 w-20 rounded-lg border border-line object-cover"
              />
              <IconButton
                size="sm"
                label="移除参考图"
                className="absolute -top-2 -right-2 h-6 w-6 bg-panel"
                onClick={() => onChange({ referenceDataUrl: null })}
              >
                <Trash2 className="h-3 w-3" />
              </IconButton>
            </div>
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-line text-ink-3">
              <ImagePlus className="h-5 w-5" />
            </div>
          )}

          <div className="space-y-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => inputRef.current?.click()}
              leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
            >
              {character.referenceDataUrl ? '更换参考图' : '上传参考图'}
            </Button>
            <p className="text-[11px] leading-4 text-ink-3">会自动压到最长边 1536，转成 JPEG。</p>
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleFile}
        />

        {error ? <p className="text-[11px] text-danger">{error}</p> : null}
      </div>

      <Field label="生成尺寸" hint="每格固定 1536×1024（3:2），画布按两格竖排裁切。">
        <Input value="1536 × 1024" readOnly disabled />
      </Field>
    </section>
  )
}
