/** 正文配图设置：shot list / 构图使用独立文本端点；生图仍走主设置。 */
import { useState } from 'react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import type { IllustrationSettings } from '../../lib/types'
import { Button, Field, Modal } from '../ui'

export function IllustrationSettingsDialog() {
  const { settingsOpen, settings } = useIllustrationStore()
  const [draft, setDraft] = useState<IllustrationSettings>(settings)

  if (settingsOpen && draft !== settings) setDraft(settings)

  return (
    <Modal open={settingsOpen} onClose={() => illustrationStore.closeSettings()} title="正文配图设置">
      <div className="flex flex-col gap-4">
        <Field label="文本端点" hint="shot list、单条重写、画面构图走这里的 chat/completions">
          <input
            value={draft.textBaseUrl}
            onChange={(event) => setDraft({ ...draft, textBaseUrl: event.target.value })}
            placeholder="如 https://api.example.com/v1"
            className="p-2.5 text-[13px]"
          />
        </Field>
        <Field label="文本端点密钥">
          <input
            type="password"
            value={draft.textApiKey}
            onChange={(event) => setDraft({ ...draft, textApiKey: event.target.value })}
            placeholder="sk-…（仅存本浏览器 IndexedDB）"
            className="p-2.5 text-[13px]"
          />
        </Field>
        <Field label="文本模型" hint="需要支持 JSON 输出；QA 回退时还需要支持 image_url">
          <input
            value={draft.textModel}
            onChange={(event) => setDraft({ ...draft, textModel: event.target.value })}
            placeholder="如 gpt-4o-mini"
            className="p-2.5 text-[13px]"
          />
        </Field>
        <Field
          label="成品字体族"
          hint="留空用系统黑体栈；填已安装字体，如 Source Han Sans SC 或 Alibaba PuHuiTi"
        >
          <input
            value={draft.fontFamily ?? ''}
            onChange={(event) => setDraft({ ...draft, fontFamily: event.target.value })}
            placeholder='"PingFang SC", "Microsoft YaHei", sans-serif'
            className="p-2.5 text-[13px]"
          />
        </Field>
        <div className="rounded-lg bg-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-2">
          配图生图走「生图工作台」的端点与模型；QA 优先用「反推设置」里的视觉端点，
          未配置时回退到这里填写的文本模型（必须支持图片输入）。
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={() => illustrationStore.closeSettings()}>取消</Button>
          <Button variant="primary" onClick={() => void illustrationStore.updateSettings(draft)}>
            保存
          </Button>
        </div>
      </div>
    </Modal>
  )
}
