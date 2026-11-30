import { Trash2, Type, Upload } from 'lucide-react'
import { type ChangeEvent, useRef, useState } from 'react'
import { Button, Field, IconButton, Select } from '@/components/ui'
import { TITLE_FONT_OPTIONS, type TitleFontConfig, type TitleFontFamily, titleFontFamily } from '@/lib/comic'
import { messageOf } from '@/lib/errors'
import { fileToFontDataUrl } from '@/lib/image-data'

interface TitleFontPickerProps {
  font: TitleFontConfig
  onChange: (font: TitleFontConfig) => void
}

export function TitleFontPicker({ font, onChange }: TitleFontPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const selectedLabel = TITLE_FONT_OPTIONS.find((option) => option.value === font.family)?.label

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setError(null)
    try {
      const dataUrl = await fileToFontDataUrl(file)
      onChange({
        family: 'custom',
        customName: file.name,
        customFamily: `ComicCustom-${Date.now().toString(36)}`,
        customDataUrl: dataUrl,
      })
    } catch (uploadError) {
      setError(messageOf(uploadError))
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line bg-panel p-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">标题字体</h2>
          <span className="text-[11px] text-ink-3">{selectedLabel}</span>
        </div>
        <p className="text-[11px] leading-5 text-ink-3">字体只影响标题叠加，不会发给图片模型。自定义字体只存本机。</p>
      </header>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field label="字体" htmlFor="comic-title-font">
          <Select
            id="comic-title-font"
            value={font.family}
            onChange={(event) => onChange({ ...font, family: event.target.value as TitleFontFamily })}
          >
            {TITLE_FONT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        {font.family === 'custom' ? (
          <div className="flex items-end gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => inputRef.current?.click()}
              leftIcon={<Upload className="h-3.5 w-3.5" />}
            >
              {font.customDataUrl ? '更换字体' : '上传字体'}
            </Button>
            {font.customDataUrl ? (
              <IconButton
                size="sm"
                label="移除自定义字体"
                onClick={() =>
                  onChange({
                    family: 'zcool',
                    customName: null,
                    customFamily: null,
                    customDataUrl: null,
                  })
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
              </IconButton>
            ) : null}
          </div>
        ) : null}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        className="hidden"
        onChange={handleFile}
      />

      {font.family === 'custom' && !font.customDataUrl ? (
        <p className="text-[11px] text-warn">还没有上传字体，画布会回退到站酷快乐体。</p>
      ) : null}

      {font.family === 'custom' && font.customName ? (
        <p className="text-[11px] text-ink-3">
          当前：<span className="text-ink-2">{font.customName}</span>（ttf / otf / woff / woff2，≤8MB）
        </p>
      ) : null}

      {error ? <p className="text-[11px] text-danger">{error}</p> : null}

      <div className="flex items-center gap-2 rounded-lg border border-line bg-subtle/30 px-3 py-2">
        <Type className="h-4 w-4 shrink-0 text-ink-3" />
        <p
          className="min-w-0 truncate text-lg text-ink"
          style={{ fontFamily: `"${titleFontFamily(font)}", "PingFang SC", sans-serif` }}
        >
          越想摆脱越缠紧
        </p>
      </div>
    </section>
  )
}
