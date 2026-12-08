import { Copy, ImagePlus, Plus, Trash2, Upload, X } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, IconButton, Input, Modal } from '@/components/ui'
import {
  ASSET_DESC_MAX,
  ASSET_NAME_MAX,
  type CharacterAsset,
  type CharacterAssetKind,
  createCharacterAsset,
  MAX_EXPRESSIONS,
  MAX_POSES,
} from '@/lib/characters'
import { useAppStore } from '@/store/appStore'

export interface AssetReferenceOption {
  id: string
  label: string
  url: string
}

interface CharacterAssetEditorProps {
  kind: CharacterAssetKind
  assets: CharacterAsset[]
  references: AssetReferenceOption[]
  resolveImage: (imageId: string) => string | null
  disabled?: boolean
  onChange: (assets: CharacterAsset[]) => void
  onUpload: (assetId: string, file: File) => void | Promise<void>
  onSetImage: (assetId: string, imageId: string | null) => void
}

const COPY = {
  expression: {
    title: '表情',
    empty: '还没有表情。加一条描述，就能让剧本按 id 引用这个表情。',
    name: '例如：无语',
    description: '例如：半睁眼直视，眉毛不动，嘴角抿平',
  },
  pose: {
    title: '动作',
    empty: '还没有动作。加一条描述，就能让剧本按 id 引用这个姿势。',
    name: '例如：趴桌',
    description: '例如：整个人趴在矮桌上，脸贴着手臂',
  },
} as const

export function CharacterAssetEditor(props: CharacterAssetEditorProps) {
  const { kind, assets, references, resolveImage, disabled, onChange, onUpload, onSetImage } = props
  const copy = COPY[kind]
  const max = kind === 'expression' ? MAX_EXPRESSIONS : MAX_POSES
  const [pickerFor, setPickerFor] = useState<string | null>(null)
  const pushToast = useAppStore((state) => state.pushToast)

  const update = (assetId: string, patch: Partial<CharacterAsset>) => {
    onChange(assets.map((item) => (item.id === assetId ? { ...item, ...patch } : item)))
  }

  const add = () => {
    if (assets.length >= max) return
    onChange([...assets, createCharacterAsset(kind)])
  }

  const copyId = async (asset: CharacterAsset) => {
    try {
      await navigator.clipboard.writeText(asset.id)
      pushToast('success', `已复制${copy.title} id`)
    } catch {
      pushToast('error', '剪贴板不可用')
    }
  }

  const current = pickerFor ? assets.find((item) => item.id === pickerFor) : null
  return (
    <section className="space-y-2.5 rounded-xl border border-line bg-bg/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-xs font-semibold text-ink">{copy.title}槽位</p>
          <Badge tone="muted">
            {assets.length}/{max}
          </Badge>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={add}
          disabled={disabled || assets.length >= max}
          leftIcon={<Plus className="h-3.5 w-3.5" />}
        >
          添加{copy.title}
        </Button>
      </div>

      {assets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-3 py-3 text-xs text-ink-3">{copy.empty}</p>
      ) : (
        <div className="space-y-2">
          {assets.map((asset, index) => {
            const url = asset.imageId ? resolveImage(asset.imageId) : null
            const uploadId = `asset-upload-${asset.id}`
            return (
              <div key={asset.id} className="space-y-2 rounded-lg border border-line bg-panel p-2.5">
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPickerFor(asset.id)}
                    disabled={disabled}
                    aria-label={`为${copy.title} ${index + 1} 选择参考图`}
                    className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-line bg-bg text-ink-3 transition-colors hover:border-accent/50 hover:text-ink disabled:cursor-default"
                  >
                    {url ? (
                      <img src={url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <ImagePlus className="h-4 w-4" />
                    )}
                  </button>

                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[8rem_minmax(0,1fr)]">
                    <Input
                      value={asset.name}
                      onChange={(event) => update(asset.id, { name: event.target.value })}
                      maxLength={ASSET_NAME_MAX}
                      placeholder={copy.name}
                      aria-label={`${copy.title} ${index + 1} 名称`}
                      className="h-8 text-xs"
                      disabled={disabled}
                    />
                    <Input
                      value={asset.description}
                      onChange={(event) => update(asset.id, { description: event.target.value })}
                      maxLength={ASSET_DESC_MAX}
                      placeholder={copy.description}
                      aria-label={`${copy.title} ${index + 1} 描述`}
                      className="h-8 text-xs"
                      disabled={disabled}
                    />
                  </div>

                  <IconButton
                    size="sm"
                    label={`复制${copy.title} id`}
                    onClick={() => void copyId(asset)}
                    disabled={disabled}
                    className="shrink-0"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </IconButton>
                  <IconButton
                    size="sm"
                    label={`删除${copy.title}`}
                    onClick={() => onChange(assets.filter((item) => item.id !== asset.id))}
                    disabled={disabled}
                    className="shrink-0 hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconButton>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-16">
                  <span className="max-w-40 truncate font-mono text-[10px] text-ink-3" title={asset.id}>
                    id: {asset.id}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setPickerFor(asset.id)} disabled={disabled}>
                    从参考图选
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => document.getElementById(uploadId)?.click()}
                    disabled={disabled}
                    leftIcon={<Upload className="h-3 w-3" />}
                  >
                    上传
                  </Button>
                  <input
                    id={uploadId}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (file) void onUpload(asset.id, file)
                    }}
                  />
                  {asset.imageId ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onSetImage(asset.id, null)}
                      disabled={disabled}
                      leftIcon={<X className="h-3 w-3" />}
                    >
                      移除图片
                    </Button>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={pickerFor !== null}
        title={`选择${copy.title}参考图`}
        description="从封面或已有参考图里挑一张；图片会在保存时复用，不额外增加参考图数量。"
        onClose={() => setPickerFor(null)}
        widthClassName="max-w-2xl"
      >
        {references.length === 0 ? (
          <p className="text-xs text-ink-3">还没有封面或参考图，先在「设定与参考图」里上传。</p>
        ) : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {references.map((reference) => (
              <button
                key={reference.id}
                type="button"
                onClick={() => {
                  if (current) onSetImage(current.id, reference.id)
                  setPickerFor(null)
                }}
                className="group space-y-1.5 text-left"
              >
                <img
                  src={reference.url}
                  alt={reference.label}
                  className="aspect-[3/4] w-full rounded-lg border border-line object-cover transition-colors group-hover:border-accent"
                />
                <span className="block truncate text-[11px] text-ink-2">{reference.label}</span>
              </button>
            ))}
          </div>
        )}
      </Modal>
    </section>
  )
}
