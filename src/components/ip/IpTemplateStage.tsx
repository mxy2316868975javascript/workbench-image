/** 内置 IP 模板库：把模板的角色、画风、配色比例和场景 Prompt 集中在一个页面。 */
import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Image as ImageIcon,
  Palette,
  Sparkles,
  Users,
} from 'lucide-react'
import { Badge, Button, Field } from '../ui'
import { copyText } from '../../lib/clipboard'
import { store } from '../../store/store'
import { illustrationStore } from '../../store/illustrationStore'
import { reverseStore } from '../../store/reverseStore'
import {
  buildTemplateScenePrompt,
  buildTemplateSheetPrompt,
  getIpTemplate,
  type IpTemplateId,
} from '../../lib/ip-template'

interface IpTemplateStageProps {
  templateId: IpTemplateId
}

/** 按配色比例生成横条宽度；第一条和最后一条用自身比例，中间项均分剩余。 */
function paletteWeights(rules: Array<{ ratio: string }>): number[] {
  if (rules.length === 0) return []
  const direct = rules.map((rule) => {
    const match = rule.ratio.match(/≈(\d+)%/)
    return match ? Number(match[1]) : 0
  })
  if (rules.length <= 2) return direct.map((value) => value || 100 / rules.length)
  const first = direct[0] || 60
  const last = direct[rules.length - 1] || 10
  const middle = Math.max(0, 100 - first - last) / (rules.length - 2)
  return rules.map((_, index) => (index === 0 ? first : index === rules.length - 1 ? last : middle))
}

export function IpTemplateStage({ templateId }: IpTemplateStageProps) {
  const template = getIpTemplate(templateId)
  const [scene, setScene] = useState('')
  const [action, setAction] = useState('')
  const [symbol, setSymbol] = useState('')
  const [copied, setCopied] = useState<'scene' | 'sheet' | null>(null)

  const weights = paletteWeights(template.style.colorRules)
  const scenePrompt = buildTemplateScenePrompt(template, scene, { action, symbol })

  const copy = async (kind: 'scene' | 'sheet') => {
    const text = kind === 'scene' ? scenePrompt : buildTemplateSheetPrompt(template)
    if (!(await copyText(text))) {
      store.log('warn', '复制失败，请手动选中文本')
      return
    }
    setCopied(kind)
    window.setTimeout(() => setCopied(null), 1500)
    store.log('success', kind === 'scene' ? '场景 Prompt 已复制' : '双人设定表 Prompt 已复制')
  }

  const openInIllustration = async () => {
    await illustrationStore.init()
    await illustrationStore.refreshIpLibrary()
    const project = illustrationStore.activeProject()
    if (project) {
      illustrationStore.selectIp(`tpl:${template.id}`)
      illustrationStore.setActiveStep(3)
      store.log('success', `「${template.name}」已设为当前配图 IP，去第 3 步生成`)
    } else {
      store.log('info', '已打开正文配图：新建项目后，在第 3 步的原创 IP 里选择这个模板')
    }
    store.setWorkspace('manga')
  }

  const openInReverse = () => {
    reverseStore.refreshIpProfiles()
    if (reverseStore.selectIp(`tpl:${template.id}`)) {
      store.setWorkspace('reverse')
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3">
      {/* 模板概要 */}
      <section className="rounded-xl border border-line bg-panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-base font-semibold text-ink">{template.name}</h2>
              <Badge tone="accent">模板 v{template.version}</Badge>
              <Badge tone="muted">双角色</Badge>
              <Badge tone="muted">固定服装</Badge>
              <Badge tone="muted">只换场景与动作</Badge>
            </div>
            <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-2">{template.summary}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => void openInIllustration()}>
              <ImageIcon className="h-3.5 w-3.5" /> 去配图使用 <ArrowRight className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" onClick={openInReverse}>
              <BookOpen className="h-3.5 w-3.5" /> 去反推组图
            </Button>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex h-2.5 overflow-hidden rounded-full border border-line">
            {template.style.colorRules.map((rule, index) => (
              <div
                key={rule.hex}
                className="border-r border-line/60 last:border-r-0"
                style={{ flexGrow: weights[index] ?? 1, backgroundColor: rule.hex }}
                title={`${rule.name} ${rule.hex} ${rule.ratio}`}
              />
            ))}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {template.style.colorRules.map((rule) => (
              <div key={rule.hex} className="flex items-start gap-2 rounded-lg border border-line bg-subtle/30 p-2">
                <span
                  className="mt-0.5 h-6 w-6 shrink-0 rounded-md border border-line"
                  style={{ backgroundColor: rule.hex }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-ink">
                    {rule.name} <span className="font-normal text-ink-3">{rule.ratio}</span>
                  </div>
                  <div className="text-[10px] text-ink-3">{rule.hex} · {rule.usage}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 两个固定角色 */}
      <section className="grid gap-3 md:grid-cols-2">
        {template.characters.map((character) => (
          <div key={character.id} className="rounded-xl border border-line bg-panel p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <Users className="h-3.5 w-3.5" />
                </span>
                <div>
                  <div className="text-[12px] font-semibold text-ink">{character.label}</div>
                  <div className="text-[10px] text-ink-3">鹅头人身 · 固定造型</div>
                </div>
              </div>
              <Badge tone="warn">{character.expression}</Badge>
            </div>
            <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-ink-2">
              {character.identity.map((line) => (
                <li key={line} className="flex gap-1.5">
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-1">
              {character.signature.map((item) => (
                <span key={item} className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] text-ink-2">
                  {item}
                </span>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-3">
              <Palette className="h-3 w-3" />
              {character.palette.join(' / ')}
            </div>
          </div>
        ))}
      </section>

      {/* 画风锁与规则 */}
      <section className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-panel p-3">
          <div className="text-[12px] font-semibold text-ink">画风锁</div>
          <dl className="mt-2 space-y-1.5 text-[11px] leading-relaxed">
            {[
              ['媒介', template.style.medium],
              ['勾线', template.style.line],
              ['阴影', template.style.shading],
              ['底色', template.style.background],
              ['文字', template.style.textNote],
            ].map(([label, value]) => (
              <div key={label} className="flex gap-2">
                <dt className="w-8 shrink-0 text-ink-3">{label}</dt>
                <dd className="text-ink-2">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="rounded-xl border border-line bg-panel p-3">
          <div className="text-[12px] font-semibold text-ink">每张不变 / 每张可变</div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg bg-success-soft/60 p-2">
              <div className="text-[10px] font-medium text-success">不变</div>
              <ul className="mt-1 space-y-1 text-[10px] leading-relaxed text-ink-2">
                {template.invariants.map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg bg-accent-soft/60 p-2">
              <div className="text-[10px] font-medium text-accent">可变</div>
              <ul className="mt-1 space-y-1 text-[10px] leading-relaxed text-ink-2">
                {template.mutable.map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-2">
            <div className="text-[10px] font-medium text-ink-3">情绪符号</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {template.expressionSymbols.map((item) => (
                <span
                  key={item.symbol}
                  className="rounded-md border border-line bg-subtle/40 px-1.5 py-0.5 text-[10px] text-ink-2"
                  title={item.meaning}
                >
                  {item.symbol} · {item.meaning}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 场景 Prompt 工作台 */}
      <section className="rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[12px] font-semibold text-ink">单张场景 Prompt</div>
            <p className="mt-0.5 text-[10px] leading-relaxed text-ink-3">
              写场景和动作；模板会自动补上两个角色、固定服装、画风与配色比例。
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="xs" variant="ghost" onClick={() => void copy('sheet')}>
              {copied === 'sheet' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              复制设定表 Prompt
            </Button>
            <Button size="xs" variant="primary" disabled={!scene.trim()} onClick={() => void copy('scene')}>
              {copied === 'scene' ? <Check className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
              复制场景 Prompt
            </Button>
          </div>
        </div>

        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <Field label="场景" hint="必填">
            <textarea
              value={scene}
              onChange={(event) => setScene(event.target.value)}
              placeholder="例如：雨天的公交站，两人挤在一把伞下等车"
              className="min-h-16 w-full resize-y p-2 text-[11px] leading-relaxed"
            />
          </Field>
          <Field label="动作" hint="可选">
            <textarea
              value={action}
              onChange={(event) => setAction(event.target.value)}
              placeholder="例如：男鹅把伞往女鹅那边偏，自己半边肩膀淋湿"
              className="min-h-16 w-full resize-y p-2 text-[11px] leading-relaxed"
            />
          </Field>
          <Field label="情绪符号" hint="可选">
            <div className="flex flex-wrap gap-1 pt-1">
              {template.expressionSymbols.map((item) => {
                const active = symbol === item.symbol
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => setSymbol(active ? '' : item.symbol)}
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] transition-colors cursor-pointer ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-subtle/40 text-ink-2 hover:border-accent/50'
                    }`}
                  >
                    {item.symbol}
                  </button>
                )
              })}
            </div>
          </Field>
        </div>

        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-bg p-2 text-[10px] leading-relaxed text-ink-2">
          {scenePrompt}
        </pre>
      </section>
    </div>
  )
}
