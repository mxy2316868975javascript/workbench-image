import { Layers } from 'lucide-react'
import { useState } from 'react'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import {
  NAIL_LENGTHS,
  NAIL_PLATFORMS,
  NAIL_SHAPES,
  NAIL_SIZE_SYSTEMS,
  NAIL_SLOT_META,
  nailSlotsForMode,
} from '@/lib/nail/presets'
import type { NailPlatform } from '@/lib/nail/types'
import { useNailWorkflow } from '../useNailWorkflow'

const BATCH_COUNTS = [3, 5, 10]

interface NailBatchDialogProps {
  onClose: () => void
}

export function NailBatchDialog({ onClose }: NailBatchDialogProps) {
  const createBatch = useNailWorkflow((state) => state.createBatch)
  const running = useNailWorkflow((state) => state.running)
  const error = useNailWorkflow((state) => state.error)
  const [name, setName] = useState('Nail Collection')
  const [count, setCount] = useState(5)
  const [platform, setPlatform] = useState<NailPlatform>('tiktok')
  const [shape, setShape] = useState('almond')
  const [length, setLength] = useState('medium')
  const [sizeSystem, setSizeSystem] = useState('S')
  const [brand, setBrand] = useState('')
  const [skuPrefix, setSkuPrefix] = useState('')
  const [autoGenerate, setAutoGenerate] = useState(true)
  const [busy, setBusy] = useState(false)

  const listingSlots = nailSlotsForMode('listing')
  const aiImageCount = listingSlots.filter((slot) => NAIL_SLOT_META[slot].kind === 'ai').length
  const canvasCardCount = listingSlots.length - aiImageCount
  const estimatedImages = count * listingSlots.length

  const handleCreate = async () => {
    if (busy || running) return
    setBusy(true)
    try {
      const created = await createBatch({
        name,
        count,
        platform,
        spec: { shape, length, sizeSystem },
        brand,
        skuPrefix,
        autoGenerate,
      })
      if (created) onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      title="新建美甲批次"
      description="AI 逐款构思不同英文设计并填入表单默认值，每款生成独立子项目和整套槽位图；款式码在批次内与本地历史都不重复，所有产出内容为英文。"
      onClose={onClose}
      closeDisabled={busy}
      widthClassName="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            取消
          </Button>
          <Button
            variant="primary"
            leftIcon={<Layers className="h-3.5 w-3.5" />}
            loading={busy}
            disabled={busy || running}
            onClick={() => void handleCreate()}
          >
            {busy
              ? `AI 正在构思 ${count} 款…`
              : error
                ? autoGenerate
                  ? `一键重试构思并生成 ${count} 款`
                  : `一键重试构思 ${count} 款`
                : autoGenerate
                  ? `创建并生成 ${count} 款`
                  : `创建 ${count} 款`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="批次名称" htmlFor="nail-batch-name">
            <Input
              id="nail-batch-name"
              value={name}
              disabled={busy}
              placeholder="e.g. Spring Collection"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="批次款数" htmlFor="nail-batch-count" hint="每款是独立的不同设计">
            <Select
              id="nail-batch-count"
              value={count}
              disabled={busy}
              onChange={(event) => setCount(Number(event.target.value))}
            >
              {BATCH_COUNTS.map((item) => (
                <option key={item} value={item}>
                  {item} 款
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="目标平台" htmlFor="nail-batch-platform">
            <Select
              id="nail-batch-platform"
              value={platform}
              disabled={busy}
              onChange={(event) => setPlatform(event.target.value as NailPlatform)}
            >
              {NAIL_PLATFORMS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="border-t border-line pt-3">
          <h3 className="text-xs font-semibold text-ink">共享甲片规格</h3>
          <p className="mt-0.5 text-[11px] text-ink-3">
            所有款式共用甲型、长度和尺码，配色、工艺、逐指设计与英文文案由 AI 逐款构思。
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="甲型" htmlFor="nail-batch-shape">
              <Select
                id="nail-batch-shape"
                value={shape}
                disabled={busy}
                onChange={(event) => setShape(event.target.value)}
              >
                {NAIL_SHAPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="长度" htmlFor="nail-batch-length">
              <Select
                id="nail-batch-length"
                value={length}
                disabled={busy}
                onChange={(event) => setLength(event.target.value)}
              >
                {NAIL_LENGTHS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="尺码" htmlFor="nail-batch-size">
              <Select
                id="nail-batch-size"
                value={sizeSystem}
                disabled={busy}
                onChange={(event) => setSizeSystem(event.target.value)}
              >
                {NAIL_SIZE_SYSTEMS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>

        <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
          <Field label="品牌名" htmlFor="nail-batch-brand" hint="可选，带入每款子项目">
            <Input
              id="nail-batch-brand"
              value={brand}
              disabled={busy}
              placeholder="e.g. Momo Nails"
              onChange={(event) => setBrand(event.target.value)}
            />
          </Field>
          <Field label="SKU 前缀" htmlFor="nail-batch-sku-prefix" hint="自动追加 -01、-02…">
            <Input
              id="nail-batch-sku-prefix"
              value={skuPrefix}
              disabled={busy}
              placeholder="e.g. PA-26"
              onChange={(event) => setSkuPrefix(event.target.value)}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-line bg-bg/50 px-3.5 py-3 text-[11px] leading-5 text-ink-2">
          <p className="font-medium text-ink">将创建 {count} 个独立子项目</p>
          <p className="mt-1 text-ink-3">
            每款 {listingSlots.length} 张图（{aiImageCount} 张 AI 生图 + {canvasCardCount} 张 Canvas 合成卡），共{' '}
            {estimatedImages} 张；AI 先为每款构思不同英文设计概念并生成唯一指纹，再锁款出完整槽位图。
          </p>
        </div>

        {error ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
        ) : null}

        <label className="flex cursor-pointer items-start gap-2 text-xs text-ink-2">
          <input
            type="checkbox"
            checked={autoGenerate}
            disabled={busy}
            className="mt-0.5 h-3.5 w-3.5"
            onChange={(event) => setAutoGenerate(event.target.checked)}
          />
          <span>
            创建后立即生成整批
            <span className="block text-[10px] text-ink-3">
              生成过程中可随时停止，已完成图片会保留，重试只补未完成槽位。
            </span>
          </span>
        </label>
      </div>
    </Modal>
  )
}
