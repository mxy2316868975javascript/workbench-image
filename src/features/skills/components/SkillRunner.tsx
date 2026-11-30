import { Check, Copy, Play, Square } from 'lucide-react'
import { useState } from 'react'
import { Badge, type BadgeTone, Button, Field, Input, Textarea } from '@/components/ui'
import type { ChatStreamStatus, UseChatStreamResult } from '@/hooks'
import { messageOf } from '@/lib/errors'
import type { OpenAIEndpoint } from '@/lib/openai'
import {
  buildSkillMessages,
  buildSkillUserMessage,
  effectiveInputs,
  missingRequiredInputs,
  type Skill,
} from '@/lib/skills'

const STATUS_LABELS: Record<ChatStreamStatus, { label: string; tone: BadgeTone }> = {
  idle: { label: '未运行', tone: 'muted' },
  streaming: { label: '生成中', tone: 'accent' },
  done: { label: '完成', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
  aborted: { label: '已停止', tone: 'warn' },
}

interface SkillRunnerProps {
  skill: Skill
  values: Record<string, string>
  onValuesChange: (values: Record<string, string>) => void
  selectedRefs: string[]
  onSelectedRefsChange: (paths: string[]) => void
  chat: UseChatStreamResult
  endpoint: OpenAIEndpoint
  defaultModel: string
  disabled: boolean
}

export function SkillRunner({
  skill,
  values,
  onValuesChange,
  selectedRefs,
  onSelectedRefsChange,
  chat,
  endpoint,
  defaultModel,
  disabled,
}: SkillRunnerProps) {
  const [copied, setCopied] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const inputs = effectiveInputs(skill)
  const missing = missingRequiredInputs(skill, values)
  const effectiveModel = skill.model ?? defaultModel
  const userMessage = buildSkillUserMessage(skill, values)
  const status = STATUS_LABELS[chat.status]
  const canRun =
    !chat.isStreaming &&
    !disabled &&
    missing.length === 0 &&
    Boolean(endpoint.baseUrl.trim()) &&
    Boolean(effectiveModel.trim())

  const updateValue = (key: string, value: string) => {
    onValuesChange({ ...values, [key]: value })
  }

  const toggleRef = (path: string) => {
    onSelectedRefsChange(
      selectedRefs.includes(path) ? selectedRefs.filter((item) => item !== path) : [...selectedRefs, path],
    )
  }

  const handleRun = async () => {
    setLocalError(null)

    try {
      const messages = await buildSkillMessages(skill, values, selectedRefs)
      await chat.start(
        endpoint,
        {
          model: effectiveModel,
          messages,
          maxTokens: skill.maxTokens ?? 4096,
          temperature: skill.temperature ?? 0.7,
        },
        { logLabel: skill.displayName },
      )
    } catch (error) {
      setLocalError(messageOf(error))
    }
  }

  const copyContent = async () => {
    if (!chat.content) return

    try {
      await navigator.clipboard.writeText(chat.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // 剪贴板被浏览器拒绝时保持原样
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-line bg-panel p-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">{skill.displayName}</h2>
          {skill.license ? <Badge>{skill.license}</Badge> : null}
          {skill.model ? <Badge tone="accent">model: {skill.model}</Badge> : null}
        </div>
        <p className="text-[11px] leading-5 text-ink-3">{skill.description || skill.name}</p>
        <p className="text-[11px] text-ink-3">
          {skill.source} · 模型 {effectiveModel || '未设置'}
        </p>
      </header>

      <p className="rounded-lg border border-line bg-subtle/40 px-3 py-2 text-[11px] leading-5 text-ink-3">
        纯文本模式：SKILL.md 与勾选的 references 会作为 system prompt；不执行 scripts/，也没有搜索、子代理和文件写入。
      </p>

      {inputs.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {inputs.map((input) => {
            const id = `skill-${skill.id}-${input.key}`

            return (
              <div key={input.key} className={input.type === 'textarea' ? 'sm:col-span-2' : undefined}>
                <Field label={input.required ? `${input.label} *` : input.label} htmlFor={id}>
                  {input.type === 'textarea' ? (
                    <Textarea
                      id={id}
                      value={values[input.key] ?? ''}
                      onChange={(event) => updateValue(input.key, event.target.value)}
                      placeholder={input.placeholder ?? undefined}
                      disabled={chat.isStreaming}
                    />
                  ) : (
                    <Input
                      id={id}
                      type={input.type === 'number' ? 'number' : 'text'}
                      value={values[input.key] ?? ''}
                      onChange={(event) => updateValue(input.key, event.target.value)}
                      placeholder={input.placeholder ?? undefined}
                      disabled={chat.isStreaming}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  )}
                </Field>
              </div>
            )
          })}
        </div>
      ) : null}

      {skill.references.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink">参考资料</p>
            <span className="text-[11px] text-ink-3">
              已选 {selectedRefs.length} / {skill.references.length}
            </span>
          </div>

          <div className="max-h-40 space-y-1 overflow-auto rounded-lg border border-line bg-subtle/30 p-2">
            {skill.references.map((reference) => (
              <label
                key={reference.path}
                className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 text-[11px] leading-4 text-ink-2 hover:bg-hover"
              >
                <input
                  type="checkbox"
                  checked={selectedRefs.includes(reference.path)}
                  onChange={() => toggleRef(reference.path)}
                  disabled={chat.isStreaming}
                  className="mt-0.5 h-3 w-3"
                />
                <span className="min-w-0 break-all">{reference.label}</span>
              </label>
            ))}
          </div>

          <p className="text-[11px] leading-4 text-ink-3">勾选后会追加到 system prompt；内容较长时会明显增加请求体。</p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          onClick={handleRun}
          loading={chat.isStreaming}
          disabled={!canRun}
          leftIcon={<Play className="h-3.5 w-3.5" />}
        >
          {chat.isStreaming ? '生成中' : '运行'}
        </Button>
        <Button
          variant="secondary"
          onClick={chat.stop}
          disabled={!chat.isStreaming}
          leftIcon={<Square className="h-3.5 w-3.5" />}
        >
          停止
        </Button>
        {missing.length > 0 ? (
          <span className="text-[11px] text-warn">还缺：{missing.map((input) => input.label).join('、')}</span>
        ) : null}
        {disabled ? (
          <span className="text-[11px] text-warn">先在 .env 配置 VITE_TEXT_BASE_URL / VITE_TEXT_MODEL</span>
        ) : null}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
          <span data-testid="skill-status">
            <Badge tone={status.tone}>{status.label}</Badge>
          </span>
          <span>模型：{effectiveModel || '未设置'}</span>
          {chat.usage ? (
            <span>
              tokens {chat.usage.promptTokens}/{chat.usage.completionTokens}/{chat.usage.totalTokens}
            </span>
          ) : null}
          {chat.finishReason ? <span>finish: {chat.finishReason}</span> : null}
          <span className="flex-1" />
          <Button
            size="sm"
            variant="ghost"
            onClick={copyContent}
            disabled={!chat.content}
            leftIcon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          >
            {copied ? '已复制' : '复制'}
          </Button>
        </div>

        {chat.error || localError ? (
          <p
            data-testid="skill-error"
            className="rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger"
          >
            {chat.error ?? localError}
          </p>
        ) : null}

        {chat.finishReason === 'length' ? (
          <p className="text-[11px] text-warn">输出被 maxTokens 截断，可调大 skill 的 maxTokens。</p>
        ) : null}

        <pre
          data-testid="skill-output"
          className="max-h-[28rem] min-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-subtle/30 p-3 text-[12px] leading-6 text-ink-2"
        >
          {chat.content || (chat.isStreaming ? '等待首个片段…' : '运行后在这里查看流式输出。')}
        </pre>

        {chat.reasoning ? (
          <details className="rounded-lg border border-line bg-subtle/30 px-3 py-2">
            <summary className="cursor-pointer text-[11px] text-ink-2">
              推理过程（{chat.reasoning.length} 字符）
            </summary>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap text-[11px] leading-5 text-ink-3">
              {chat.reasoning}
            </pre>
          </details>
        ) : null}
      </div>

      <details className="rounded-lg border border-line bg-subtle/30 px-3 py-2">
        <summary className="cursor-pointer text-[11px] text-ink-2">查看发送内容</summary>
        <div className="mt-2 space-y-1 text-[11px] text-ink-3">
          <p>
            system：SKILL.md {skill.body.length} 字符
            {selectedRefs.length > 0 ? ` + ${selectedRefs.length} 个 reference` : ''}
          </p>
          <p>user：{userMessage.length} 字符</p>
        </div>
        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-[11px] leading-5 text-ink-2">
          {`[system]\n${skill.body}\n\n[user]\n${userMessage}`}
        </pre>
        {selectedRefs.length > 0 ? (
          <p className="mt-2 text-[11px] leading-5 text-ink-3">
            已选 references：
            {selectedRefs.map((path) => path.split('/references/')[1] ?? path).join('、')}
          </p>
        ) : null}
      </details>
    </section>
  )
}
