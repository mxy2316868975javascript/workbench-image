import { Download, ImagePlus, Save, Sparkles, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Badge, Button, Field, IconButton, Input, Modal, Select, Spinner, Textarea } from '@/components/ui'
import {
  buildPromptStudioDraft,
  type CharacterCard,
  type CharacterShot,
  isValidShotSize,
  NAME_MAX_LENGTH,
  PROMPT_STUDIO_GENERATION,
  type PreparedImage,
  type SaveCharacterInput,
  SHOT_NEGATIVE_MAX_LENGTH,
  SHOT_PROMPT_MAX_LENGTH,
} from '@/lib/characters'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { prepareImageFile, REFERENCE_MAX_EDGE } from '@/lib/image-file'
import { PROMPT_PRESETS } from '@/lib/promptPresets'
import { downloadBlob } from '@/lib/zip'
import { type ShotResult, useShotGeneration } from '../useShotGeneration'

const STUDIO_SHOT_ID = 'prompt-studio'
const MAX_REFERENCES = 3

interface StudioReference {
  prepared: PreparedImage
  dataUrl: string
}

interface StudioRequest {
  prompt: string
  negativePrompt: string
  size: string
  seed: number | null
  references: StudioReference[]
}

interface PromptStudioDialogProps {
  onClose: () => void
  onSave: (input: SaveCharacterInput) => Promise<CharacterCard>
  onSaved: () => void
}

function initialPreset() {
  return PROMPT_PRESETS[0]
}

function parseSeed(value: string): number | null {
  const text = value.trim()
  if (!text) return null
  const number = Number(text)
  return Number.isInteger(number) && number >= 0 ? number : null
}

function downloadName(result: ShotResult): string {
  const ext = result.prepared.mime.includes('png') ? 'png' : result.prepared.mime.includes('jpeg') ? 'jpg' : 'webp'
  return `ip-avatar-${new Date().toISOString().slice(0, 10)}.${ext}`
}

export function PromptStudioDialog({ onClose, onSave, onSaved }: PromptStudioDialogProps) {
  const preset = initialPreset()
  const [name, setName] = useState('IP 头像')
  const [presetId, setPresetId] = useState(preset?.id ?? '')
  const [prompt, setPrompt] = useState(preset?.prompt ?? '')
  const [negativePrompt, setNegativePrompt] = useState(preset?.negativePrompt ?? '')
  const [size, setSize] = useState(preset?.size ?? '1024x1024')
  const [seedInput, setSeedInput] = useState('')
  const [references, setReferences] = useState<StudioReference[]>([])
  const [preparing, setPreparing] = useState(false)
  const [result, setResult] = useState<ShotResult | null>(null)
  const [resultRequest, setResultRequest] = useState<StudioRequest | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const requestRef = useRef<StudioRequest | null>(null)

  const generation = useShotGeneration({
    generation: PROMPT_STUDIO_GENERATION,
    onRunningChange: () => {},
    onResult: (_shot, shotResult) => {
      setResult(shotResult)
      setResultRequest(requestRef.current)
    },
  })

  const configured = isEndpointConfigured(ENDPOINTS.image)
  const running = generation.isRunning
  const generationError = generation.errors[STUDIO_SHOT_ID] ?? null
  const preview = running ? generation.partialUrl : (result?.preview ?? null)

  const applyPreset = (id: string) => {
    const next = PROMPT_PRESETS.find((item) => item.id === id)
    if (!next) {
      setPresetId('')
      return
    }
    setPresetId(next.id)
    setPrompt(next.prompt)
    setNegativePrompt(next.negativePrompt)
    setSize(next.size)
  }

  const handlePromptChange = (value: string) => {
    setPrompt(value)
    setPresetId('')
  }

  const handleNegativeChange = (value: string) => {
    setNegativePrompt(value)
    setPresetId('')
  }

  const handleSizeChange = (value: string) => {
    setSize(value)
    setPresetId('')
  }

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length || running || preparing) return
    const remaining = MAX_REFERENCES - references.length
    if (remaining <= 0) {
      setError(`参考图最多 ${MAX_REFERENCES} 张`)
      return
    }

    setError(null)
    setPreparing(true)
    try {
      const next: StudioReference[] = []
      for (const file of Array.from(files).slice(0, remaining)) {
        const prepared = await prepareImageFile(file, { maxEdge: REFERENCE_MAX_EDGE })
        next.push({ prepared, dataUrl: await blobToDataUrl(prepared.blob) })
      }
      setReferences((previous) => [...previous, ...next].slice(0, MAX_REFERENCES))
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setPreparing(false)
    }
  }

  const handleGenerate = () => {
    setError(null)
    if (!configured) {
      setError('未配置图片端点：先在 .env 设置 VITE_DEFAULT_BASE_URL 与 VITE_DEFAULT_MODEL')
      return
    }
    const promptText = prompt.trim()
    const negativeText = negativePrompt.trim()

    if (!promptText) {
      setError('提示词不能为空')
      return
    }
    if (promptText.length > SHOT_PROMPT_MAX_LENGTH) {
      setError(`提示词最多 ${SHOT_PROMPT_MAX_LENGTH} 字`)
      return
    }
    if (negativeText.length > SHOT_NEGATIVE_MAX_LENGTH) {
      setError(`负向词最多 ${SHOT_NEGATIVE_MAX_LENGTH} 字`)
      return
    }
    if (!isValidShotSize(size)) {
      setError('尺寸需要是 宽x高 格式')
      return
    }
    if (seedInput.trim() && parseSeed(seedInput) === null) {
      setError('seed 需要非负整数')
      return
    }

    const seed = parseSeed(seedInput)
    const request: StudioRequest = {
      prompt: promptText,
      negativePrompt: negativeText,
      size: size.trim(),
      seed,
      references: [...references],
    }
    requestRef.current = request
    setResult(null)
    setResultRequest(null)

    const shot: CharacterShot = {
      id: STUDIO_SHOT_ID,
      purpose: '提示词生图',
      prompt: promptText,
      promptMode: 'full',
      negativePrompt: negativeText,
      size: size.trim(),
      seed,
      role: 'cover',
      referenceIds: references.map((item) => item.prepared.id),
      candidateCount: 1,
      view: null,
    }

    void generation.generateAll([
      {
        shot,
        prompt: promptText,
        negativePrompt: negativeText,
        referenceDataUrls: references.map((item) => item.dataUrl),
        autoUseCover: false,
        seed: seed ?? undefined,
      },
    ])
  }

  const handleDownload = () => {
    if (!result) return
    downloadBlob(result.prepared.blob, downloadName(result))
  }

  const handleSaveCard = async () => {
    if (!result || !resultRequest || saving) return
    setError(null)
    setSaving(true)
    try {
      const draft = buildPromptStudioDraft({
        name,
        prompt: resultRequest.prompt,
        negativePrompt: resultRequest.negativePrompt,
        size: resultRequest.size,
        seed: result.seed ?? resultRequest.seed,
        referenceIds: resultRequest.references.map((item) => item.prepared.id),
      })
      await onSave({
        id: null,
        draft,
        cover: result.prepared,
        removeCover: false,
        addReferences: resultRequest.references.map((item) => item.prepared),
        removeReferenceIds: [],
        addAssets: [],
        removeAssetImageIds: [],
      })
      onSaved()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  const handleClose = () => {
    if (saving) return
    generation.stop()
    onClose()
  }

  return (
    <Modal
      open
      title="提示词生图"
      description="选预设或直接写完整提示词，生成后可下载或存为角色卡。"
      onClose={handleClose}
      closeDisabled={saving}
      widthClassName="max-w-2xl"
      footer={
        <Button variant="ghost" onClick={handleClose} disabled={saving}>
          关闭
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="角色卡名称" htmlFor="prompt-studio-name">
            <Input
              id="prompt-studio-name"
              value={name}
              maxLength={NAME_MAX_LENGTH}
              onChange={(event) => setName(event.target.value)}
              disabled={running || saving}
            />
          </Field>
          <Field label="预设" htmlFor="prompt-studio-preset" hint="应用后可继续修改">
            <Select
              id="prompt-studio-preset"
              value={presetId}
              onChange={(event) => applyPreset(event.target.value)}
              disabled={running || saving}
            >
              <option value="">自定义</option>
              {PROMPT_PRESETS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="完整提示词" htmlFor="prompt-studio-prompt" hint="full 模式原样发送，不追加任何内容">
          <Textarea
            id="prompt-studio-prompt"
            value={prompt}
            onChange={(event) => handlePromptChange(event.target.value)}
            placeholder="直接写发给模型的完整提示词"
            className="min-h-36 font-mono text-[11px] leading-5"
            disabled={running || saving}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem]">
          <Field label="负向词" htmlFor="prompt-studio-negative">
            <Textarea
              id="prompt-studio-negative"
              value={negativePrompt}
              onChange={(event) => handleNegativeChange(event.target.value)}
              placeholder="留空表示不使用负向词"
              className="min-h-20 text-xs"
              disabled={running || saving}
            />
          </Field>
          <Field label="尺寸" htmlFor="prompt-studio-size">
            <Input
              id="prompt-studio-size"
              value={size}
              onChange={(event) => handleSizeChange(event.target.value)}
              placeholder="1024x1024"
              className="font-mono"
              disabled={running || saving}
              spellCheck={false}
            />
          </Field>
          <Field label="seed" htmlFor="prompt-studio-seed" hint="留空随机">
            <Input
              id="prompt-studio-seed"
              value={seedInput}
              onChange={(event) => setSeedInput(event.target.value)}
              placeholder="随机"
              type="number"
              min={0}
              className="font-mono"
              disabled={running || saving}
            />
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-2">
              参考图 {references.length}/{MAX_REFERENCES}
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={running || saving || preparing || references.length >= MAX_REFERENCES}
              leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
            >
              {preparing ? '处理中…' : '添加参考图'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(event) => {
                void handleFiles(event.target.files)
                event.target.value = ''
              }}
            />
          </div>
          {references.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {references.map((item) => (
                <div
                  key={item.prepared.id}
                  className="relative h-16 w-16 overflow-hidden rounded-lg border border-line bg-panel"
                >
                  <img src={item.dataUrl} alt="参考图" className="h-full w-full object-cover" />
                  <IconButton
                    size="sm"
                    label="移除参考图"
                    onClick={() =>
                      setReferences((previous) => previous.filter((entry) => entry.prepared.id !== item.prepared.id))
                    }
                    disabled={running || saving}
                    className="absolute right-0.5 top-0.5 border-line/70 bg-panel/85 backdrop-blur"
                  >
                    <X className="h-3 w-3" />
                  </IconButton>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-ink-3">不传参考图就是纯文生图；最多 3 张。</p>
          )}
        </div>

        {!configured ? (
          <p className="rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-xs text-warn">
            未配置图片端点：先在 .env 设置 VITE_DEFAULT_BASE_URL 与 VITE_DEFAULT_MODEL。
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            onClick={handleGenerate}
            loading={running}
            disabled={preparing || saving || !prompt.trim() || !configured}
            leftIcon={<Sparkles className="h-4 w-4" />}
          >
            {running ? '生成中…' : '生成'}
          </Button>
          {running ? <Badge tone="accent">流式生成中</Badge> : null}
          {result ? <Badge tone="success">已完成</Badge> : null}
        </div>

        {(error ?? generationError) ? (
          <p role="alert" className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
            {error ?? generationError}
          </p>
        ) : null}

        {preview ? (
          <div className="rounded-xl border border-line bg-bg/50 p-3">
            <div className="flex flex-wrap gap-3">
              <img src={preview} alt="生成结果" className="h-40 w-40 rounded-xl object-cover" />
              <div className="min-w-40 flex-1 space-y-1.5 text-xs text-ink-2">
                <p>尺寸：{resultRequest?.size ?? size}</p>
                <p>seed：{result?.seed ?? resultRequest?.seed ?? '随机'}</p>
                <p>参考图：{resultRequest?.references.length ?? references.length} 张</p>
                {result ? <p className="line-clamp-3 text-ink-3">提示词：{result.prompt}</p> : null}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleDownload}
                    disabled={!result || running}
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                  >
                    下载
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void handleSaveCard()}
                    loading={saving}
                    disabled={!result || !resultRequest || running}
                    leftIcon={<Save className="h-3.5 w-3.5" />}
                  >
                    存为角色卡
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : running ? (
          <div className="flex items-center gap-2 rounded-xl border border-dashed border-accent/40 bg-accent-soft/30 px-3 py-6 text-xs text-accent">
            <Spinner className="h-4 w-4" />
            正在生成，完成后可以下载或存为角色卡。
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
