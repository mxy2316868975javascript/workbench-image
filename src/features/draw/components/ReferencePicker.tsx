/** 参考图选择：校验、压缩、转 data URL，最多 3 张。 */

import { ImagePlus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button, IconButton } from '@/components/ui'
import { type DrawReference, MAX_DRAW_REFERENCES } from '@/lib/draw/types'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { prepareImageFile, REFERENCE_MAX_EDGE } from '@/lib/image-file'
import { useAppStore } from '@/store/appStore'

interface ReferencePickerProps {
  references: DrawReference[]
  disabled?: boolean
  onAdd: (references: DrawReference[]) => void
  onRemove: (id: string) => void
}

export function ReferencePicker({ references, disabled = false, onAdd, onRemove }: ReferencePickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [adding, setAdding] = useState(false)
  const pushToast = useAppStore((state) => state.pushToast)
  const canAdd = references.length < MAX_DRAW_REFERENCES

  const pickFiles = async (files: File[]) => {
    const available = MAX_DRAW_REFERENCES - references.length
    if (available <= 0) {
      pushToast('error', `最多添加 ${MAX_DRAW_REFERENCES} 张参考图`)
      return
    }
    if (files.length > available) {
      pushToast('error', `最多添加 ${MAX_DRAW_REFERENCES} 张参考图，已忽略多余文件`)
    }

    setAdding(true)
    const added: DrawReference[] = []
    try {
      for (const file of files.slice(0, available)) {
        try {
          const prepared = await prepareImageFile(file, {
            maxEdge: REFERENCE_MAX_EDGE,
            quality: 0.92,
          })
          added.push({
            id: prepared.id,
            name: file.name,
            blob: prepared.blob,
            dataUrl: await blobToDataUrl(prepared.blob),
            width: prepared.width,
            height: prepared.height,
          })
        } catch (error) {
          pushToast('error', `${file.name}：${messageOf(error)}`)
        }
      }
      if (added.length > 0) onAdd(added)
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink">参考图</span>
        <span className="text-[11px] text-ink-3">
          {references.length}/{MAX_DRAW_REFERENCES}
        </span>
      </div>

      {references.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {references.map((reference) => (
            <div key={reference.id} className="group relative overflow-hidden rounded-lg border border-line bg-subtle">
              <img
                src={reference.dataUrl}
                alt={reference.name || '参考图'}
                className="aspect-square w-full object-cover"
                draggable={false}
              />
              <IconButton
                label={`移除 ${reference.name || '参考图'}`}
                size="sm"
                disabled={disabled || adding}
                onClick={() => onRemove(reference.id)}
                className="absolute top-1 right-1 h-6 w-6 border-scrim/40 bg-scrim/70 text-white hover:bg-scrim"
              >
                <X className="h-3 w-3" />
              </IconButton>
            </div>
          ))}
        </div>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length > 0) void pickFiles(files)
        }}
      />
      <Button
        variant="secondary"
        size="sm"
        className="w-full"
        leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
        loading={adding}
        disabled={disabled || !canAdd}
        onClick={() => inputRef.current?.click()}
      >
        {canAdd ? '添加参考图' : '参考图已满'}
      </Button>
      <p className="text-[11px] leading-4 text-ink-3">支持 PNG / JPEG / WebP，单张不超过 12MB；有参考图时走图生图。</p>
    </div>
  )
}
