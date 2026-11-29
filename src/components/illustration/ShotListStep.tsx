/** 第 2 步：先出配图策略。只编辑上游规定的 7 个字段，构图留到第 3 步。 */
import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { store } from '../../store/store'
import { XIAOHEI_STRUCTURES } from '../../lib/illustration/xiaohei'
import { isPlanStale, paragraphAt, splitParagraphs } from '../../lib/illustration/project'
import { shotWarnings } from '../../lib/illustration/prompt'
import type { IllustrationShot } from '../../lib/types'
import { Badge, Button, Field, Select } from '../ui'

const STRUCTURE_OPTIONS = XIAOHEI_STRUCTURES.map((item) => ({
  value: item.name,
  label: `${item.name} · ${item.suitable}`,
}))

function splitList(value: string): string[] {
  const out: string[] = []
  for (const item of value.split(/[/|｜、\n]/)) {
    const text = item.trim()
    if (text && !out.includes(text)) out.push(text)
  }
  return out
}

/** 数组字段的输入框：失焦或回车才提交，避免输入分隔符时被清空。 */
function MultiInput({
  values,
  onChange,
  placeholder,
}: {
  values: string[]
  onChange: (next: string[]) => void
  placeholder?: string
}) {
  const joined = values.join(' / ')
  const [draft, setDraft] = useState(joined)
  useEffect(() => {
    setDraft(joined)
  }, [joined])
  const commit = () => {
    onChange(splitList(draft))
    setDraft(splitList(draft).join(' / '))
  }
  return (
    <input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        }
      }}
      placeholder={placeholder}
      className="p-2.5 text-[13px]"
    />
  )
}

export function ShotListStep() {
  const { activeProjectId, projects, planning, planError, replanning } = useIllustrationStore()
  const project = activeProjectId ? projects[activeProjectId] : undefined
  if (!project) return null

  const paragraphCount = splitParagraphs(project.article).length
  const stale = isPlanStale(project)

  const regenerate = () => {
    store.requestConfirm({
      title: '重新生成配图策略',
      message: `会覆盖现有 ${project.shots.length} 条 shot list；已经生成的图片仍保留在历史里。`,
      confirmText: '重新生成',
      run: () => illustrationStore.generatePlan(),
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent">{project.shots.length} 条</Badge>
        <span className="text-[11px] text-ink-3">默认 4-8 张；短文 1-3；长文不超过 9</span>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" disabled={planning} onClick={regenerate}>
            {planning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            重新生成策略
          </Button>
          <Button size="sm" onClick={() => illustrationStore.addShot()}>
            <Plus className="h-3.5 w-3.5" /> 添加一条
          </Button>
        </div>
      </div>

      {stale && (
        <div className="rounded-lg bg-warn-soft px-3 py-2 text-[11px] leading-relaxed text-warn">
          正文在策略生成后又改过；现有 shot list 可能已经过期，建议重新生成。
        </div>
      )}
      {planError && (
        <div className="rounded-lg bg-danger-soft px-3 py-2 text-[11px] leading-relaxed text-danger">
          {planError}
        </div>
      )}

      {project.shots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-12 text-center text-xs text-ink-3">
          还没有配图策略。回到第 1 步粘贴文章并生成。
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {project.shots.map((shot, index) => (
            <ShotCard
              key={shot.id}
              shot={shot}
              index={index}
              total={project.shots.length}
              paragraphCount={paragraphCount}
              article={project.article}
              replanning={!!replanning[shot.id]}
            />
          ))}
        </div>
      )}

      <div className="flex justify-end pt-1">
        <Button
          variant="primary"
          disabled={project.shots.length === 0}
          onClick={() => illustrationStore.setActiveStep(3)}
        >
          下一步：单张生成 <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  )
}

function ShotCard({
  shot,
  index,
  total,
  paragraphCount,
  article,
  replanning,
}: {
  shot: IllustrationShot
  index: number
  total: number
  paragraphCount: number
  article: string
  replanning: boolean
}) {
  const paragraph = paragraphAt(article, shot.afterParagraph)
  const warnings = shotWarnings({
    theme: shot.theme,
    structure: shot.structure,
    coreIdea: shot.coreIdea,
    characterAction: shot.characterAction,
    composition: shot.composition ?? '',
    elements: shot.elements,
    labels: shot.labels,
  }).filter((warning) => warning.field !== 'composition')

  const remove = () => {
    store.requestConfirm({
      title: '删除这条配图策略',
      message: `删除「${shot.theme || `第 ${index + 1} 条`}」？已生成的图片仍保留在历史里。`,
      confirmText: '删除',
      run: () => illustrationStore.removeShot(shot.id),
    })
  }

  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent">
          {index + 1}
        </span>
        <Badge tone="muted">{shot.structure}</Badge>
        {shot.composition && <Badge tone="success">已发明构图</Badge>}
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            title="上移"
            disabled={index === 0}
            onClick={() => illustrationStore.moveShot(shot.id, -1)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink disabled:opacity-30"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="下移"
            disabled={index === total - 1}
            onClick={() => illustrationStore.moveShot(shot.id, 1)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink disabled:opacity-30"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="删除"
            onClick={remove}
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-danger-soft hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="放在第几段后" hint="0 = 开头">
          <input
            type="number"
            min={0}
            max={paragraphCount}
            value={shot.afterParagraph}
            onChange={(event) => {
              const next = Number(event.target.value)
              illustrationStore.updateShot(shot.id, {
                afterParagraph: Number.isFinite(next)
                  ? Math.min(Math.max(0, Math.round(next)), paragraphCount)
                  : 0,
              })
            }}
            className="p-2.5 text-[13px]"
          />
        </Field>
        <Field label="图的主题">
          <input
            value={shot.theme}
            onChange={(event) => illustrationStore.updateShot(shot.id, { theme: event.target.value })}
            placeholder="例：两个断点"
            className="p-2.5 text-[13px]"
          />
        </Field>
      </div>

      <div className="mt-3">
        <Field label="核心意思">
          <textarea
            value={shot.coreIdea}
            onChange={(event) => illustrationStore.updateShot(shot.id, { coreIdea: event.target.value })}
            placeholder="这张图要表达的核心意思，一句话讲清"
            className="min-h-16 w-full resize-y p-2.5 text-[13px] leading-relaxed"
          />
        </Field>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="结构类型" hint="8 选 1">
          <Select
            value={shot.structure}
            options={STRUCTURE_OPTIONS}
            onChange={(value) =>
              illustrationStore.updateShot(shot.id, {
                structure: value as IllustrationShot['structure'],
              })
            }
          />
        </Field>
        <Field label="小黑在图里做什么">
          <input
            value={shot.characterAction}
            onChange={(event) =>
              illustrationStore.updateShot(shot.id, { characterAction: event.target.value })
            }
            placeholder="例：小黑在两段传送带之间搬规则文件"
            className="p-2.5 text-[13px]"
          />
        </Field>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="建议元素" hint="斜杠分隔">
          <MultiInput
            values={shot.elements}
            onChange={(elements) => illustrationStore.updateShot(shot.id, { elements })}
            placeholder="例：传送带 / rules 文件 / 压缩砖"
          />
        </Field>
        <Field label="建议中文标注" hint="5-8 处，每处 2-8 字">
          <MultiInput
            values={shot.labels}
            onChange={(labels) => illustrationStore.updateShot(shot.id, { labels })}
            placeholder="例：规则 / 断点 / 上下文"
          />
        </Field>
      </div>

      {warnings.length > 0 && (
        <div className="mt-3 flex flex-col gap-1">
          {warnings.map((warning) => (
            <div key={`${warning.field}:${warning.message}`} className="text-[11px] text-warn">
              · {warning.message}
            </div>
          ))}
        </div>
      )}

      {paragraph && (
        <div className="mt-3 rounded-lg border border-line bg-subtle/30 px-2.5 py-2">
          <div className="text-[10px] font-medium text-ink-3">对应段落</div>
          <div className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-ink-2">{paragraph}</div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="xs"
          disabled={replanning}
          onClick={() => void illustrationStore.replanShot(shot.id)}
        >
          {replanning ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
          重写这条
        </Button>
        <Button
          size="xs"
          disabled={replanning}
          onClick={() =>
            void illustrationStore.replanShot(shot.id, '换一个更怪但成立的隐喻，不要复刻旧案例')
          }
        >
          <Wand2 className="h-3 w-3" /> 换隐喻
        </Button>
        <span className="ml-auto text-[10px] text-ink-3">构图在第 3 步生成，不进入 shot list</span>
      </div>
    </div>
  )
}
