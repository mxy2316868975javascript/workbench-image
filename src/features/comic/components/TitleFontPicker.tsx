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
    <div className="space-y-2.5 rounded-xl border border-line bg-bg/50 p-3.5">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field label="标题字体" htmlFor="comic-title-font">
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
              {font.customDataUrl ? '换字体' : '传字体'}
            </Button>
            {font.customDataUrl ? (
              <IconButton
                size="sm"
                label="移除自定义字体"
                onClick={() =>
                  onChange({
                    family: 'mashan',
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
        <p className="text-[11px] text-warn">尚未上传字体文件，当前回退使用站酷快乐体。</p>
      ) : null}

      {font.family === 'custom' && font.customName ? (
        <p className="truncate text-[11px] text-ink-3">已载入：{font.customName}</p>
      ) : null}

      {error ? <p className="text-xs text-danger">{error}</p> : null}

      <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-1.5">
        <Type className="h-3.5 w-3.5 shrink-0 text-accent" />
        <p
          className="min-w-0 truncate text-base text-ink"
          style={{ fontFamily: `"${titleFontFamily(font)}", "PingFang SC", sans-serif` }}
        >
          {font.family === 'kalam' ? 'The day I stopped waiting' : '越想摆脱越缠紧'}
        </p>
      </div>
    </div>
  )
}
