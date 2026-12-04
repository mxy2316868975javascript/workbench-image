import { type FormEvent, useEffect, useId, useState } from 'react'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import { MAX_TITLE_LENGTH } from '@/lib/content/constants'
import { messageOf } from '@/lib/errors'
import type { NewPostDialogProps as NewPostDialogContract } from '../contracts'
import type { WorkbenchCharacterOption } from '../useWorkbenchStore'

export interface NewPostDialogProps extends NewPostDialogContract {
  characters?: WorkbenchCharacterOption[]
  charactersLoading?: boolean
  charactersError?: string | null
}

export function NewPostDialog({
  open,
  onClose,
  onCreate,
  characters = [],
  charactersLoading = false,
  charactersError = null,
}: NewPostDialogProps) {
  const formId = useId()
  const titleId = useId()
  const characterId = useId()
  const [title, setTitle] = useState('')
  const [ipCharacterId, setIpCharacterId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setTitle('')
    setIpCharacterId('')
    setBusy(false)
    setError(null)
  }, [open])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setError('请先填写图文标题。')
      return
    }

    setBusy(true)
    setError(null)
    try {
      await onCreate({ title: trimmed, ipCharacterId: ipCharacterId || null })
      onClose()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      title="新建图文"
      description="创建后进入图文工作台，先写剧本，再规划页面和画面。"
      onClose={onClose}
      closeDisabled={busy}
      footer={
        <>
          <Button className="min-h-11" variant="ghost" onClick={onClose} disabled={busy}>
            取消
          </Button>
          <Button
            className="min-h-11"
            type="submit"
            form={formId}
            variant="primary"
            loading={busy}
            disabled={title.trim().length === 0}
          >
            创建图文
          </Button>
        </>
      }
    >
      <form id={formId} className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
        <Field
          label="标题"
          htmlFor={titleId}
          hint={`${title.length}/${MAX_TITLE_LENGTH} 字。标题决定封面第一眼的点击。`}
        >
          <Input
            id={titleId}
            data-dialog-initial-focus
            value={title}
            maxLength={MAX_TITLE_LENGTH}
            placeholder="例如：末班车之后"
            disabled={busy}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>

        <Field
          label="角色卡"
          htmlFor={characterId}
          hint={
            charactersError
              ? charactersError
              : characters.length === 0
                ? '暂无角色卡，可以先创建图文，稍后再关联。'
                : '可选。关联后会在画面脚本里引用角色设定。'
          }
        >
          <Select
            id={characterId}
            value={ipCharacterId}
            disabled={busy || charactersLoading || characters.length === 0}
            onChange={(event) => setIpCharacterId(event.target.value)}
          >
            <option value="">不使用角色卡</option>
            {characters.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </Select>
        </Field>

        {charactersLoading ? <p className="text-[11px] text-ink-3">正在读取角色卡…</p> : null}
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger"
          >
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  )
}
