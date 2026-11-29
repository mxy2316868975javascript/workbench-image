/** 第 1 步：消化正文。粘贴文章，交给文本模型提炼认知锚点并生成 shot list。 */
import { useRef, useState } from 'react'
import { ArrowRight, FileUp, Loader2, Sparkles } from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { store } from '../../store/store'
import { splitParagraphs } from '../../lib/illustration/project'
import { Button, Field } from '../ui'

export function DigestStep() {
  const { activeProjectId, projects, planning, planError } = useIllustrationStore()
  const project = activeProjectId ? projects[activeProjectId] : undefined
  const fileRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  if (!project) return null

  const paragraphs = splitParagraphs(project.article).length
  const hasShots = project.shots.length > 0

  const runPlan = () => {
    if (hasShots) {
      store.requestConfirm({
        title: '重新生成配图策略',
        message: `会覆盖现有 ${project.shots.length} 条 shot list；已经生成的图片仍保留在历史里。`,
        confirmText: '重新生成',
        run: () => illustrationStore.generatePlan(),
      })
    } else {
      void illustrationStore.generatePlan()
    }
  }

  const importMarkdown = async (file: File | undefined) => {
    if (!file) return
    setImporting(true)
    try {
      const text = await file.text()
      illustrationStore.updateArticle(project.id, text)
      if (!project.title.trim() || project.title === '未命名配图') {
        illustrationStore.updateTitle(project.id, file.name.replace(/\.(md|markdown|txt)$/i, ''))
      }
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      <div className="rounded-xl border border-line bg-panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-ink">第 1 步 · 消化正文</div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              默认 4-8 张；短文 1-3 张；长文不超过 9 张。不平均配图，只选认知锚点。
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-ink-3">
            <span>{project.article.length} 字</span>
            <span>·</span>
            <span>{paragraphs} 段</span>
          </div>
        </div>

        {project.source && (
          <div className="mb-3 rounded-lg border border-line bg-subtle/30 px-3 py-2 text-[11px] leading-relaxed text-ink-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">
                来源：{project.source.kind === 'xhs' ? '小红书' : '反推'}
                {project.source.title ? `《${project.source.title}》` : ''}
              </span>
              {project.source.author && <span className="text-ink-3">@{project.source.author}</span>}
            </div>
            {project.source.caption && (
              <details className="mt-1">
                <summary className="cursor-pointer text-[10px] text-ink-3">
                  笔记正文（只做文案风格参考，{project.source.caption.length} 字）
                </summary>
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-ink-3">
                  {project.source.caption}
                </pre>
              </details>
            )}
            {project.source.styleBrief && (
              <div className="mt-1 text-[10px] text-ink-3">
                配图风格参考只影响 shot list 选题/结构，不进入最终 Prompt；画面仍按小黑视觉 DNA。
              </div>
            )}
            <div className="mt-1 text-[10px] text-ink-3">
              当前文章可以自由编辑；如果只想用链接的风格、自己写文案，直接替换下面的正文后重新生成 shot list。
            </div>
          </div>
        )}

        <Field label="项目标题">
          <input
            value={project.title}
            onChange={(event) => illustrationStore.updateTitle(project.id, event.target.value)}
            placeholder="给这组配图起个名字"
            className="p-2.5 text-[13px]"
          />
        </Field>

        <div className="mt-3">
          <Field label="文章正文" hint="支持 Markdown；按空行分段">
            <textarea
              value={project.article}
              onChange={(event) => illustrationStore.updateArticle(project.id, event.target.value)}
              placeholder="把中文文章粘贴到这里。AI 会先消化正文，再输出 4-8 条 shot list。"
              className="min-h-72 w-full resize-y p-3 text-[13px] leading-relaxed placeholder:text-ink-3"
            />
          </Field>
        </div>

        {planError && (
          <div className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[11px] leading-relaxed text-danger">
            {planError}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            disabled={planning || !project.article.trim()}
            onClick={runPlan}
          >
            {planning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {planning ? '正在消化正文…' : hasShots ? '重新生成配图策略' : '分析并生成配图策略'}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            className="hidden"
            onChange={(event) => {
              void importMarkdown(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <Button disabled={importing || planning} onClick={() => fileRef.current?.click()}>
            {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
            导入 Markdown
          </Button>
          {hasShots && (
            <Button variant="ghost" onClick={() => illustrationStore.setActiveStep(2)}>
              查看配图策略 <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-dashed border-line bg-panel/50 p-4 text-[11px] leading-relaxed text-ink-3">
        <div className="font-medium text-ink-2">上游规则</div>
        <p className="mt-1">
          先消化正文，再出 shot list；每张图只讲一个核心结构；小黑必须承担核心动作；
          不复刻旧案例构图。这个阶段只策划，不生成图片。
        </p>
        <p className="mt-2">
          上游示例只用于校准线条密度、留白、颜色克制和小黑气质，不要照抄构图：
          <a
            href="https://github.com/helloianneo/ian-xiaohei-illustrations"
            target="_blank"
            rel="noreferrer"
            className="ml-1 text-accent underline-offset-2 hover:underline"
          >
            Ian Xiaohei Illustrations（MIT）
          </a>
        </p>
      </div>
    </div>
  )
}
