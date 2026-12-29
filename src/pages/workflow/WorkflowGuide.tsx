import { Check, Copy, Frame, ImagePlus, Layers, Package, Palette, Ruler, Search, ShieldCheck, Type } from 'lucide-react'
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'
import { copyText } from '@/lib/clipboard'
import {
  CURL_SNIPPET,
  FFMPEG_SNIPPET,
  LAYOUT_SPECS,
  PILLOW_SNIPPET,
  PITFALLS,
  PROMPT_TEMPLATE,
  TREE_SNIPPET,
  WORKFLOW_STEPS,
  type WorkflowStep,
} from './workflowData'
import './workflow.css'

const STEP_ICONS: Record<string, ReactNode> = {
  source: <Search className="h-4 w-4" />,
  layout: <Ruler className="h-4 w-4" />,
  style: <Palette className="h-4 w-4" />,
  assets: <Layers className="h-4 w-4" />,
  generate: <ImagePlus className="h-4 w-4" />,
  compose: <Frame className="h-4 w-4" />,
  type: <Type className="h-4 w-4" />,
  qa: <ShieldCheck className="h-4 w-4" />,
  deliver: <Package className="h-4 w-4" />,
}

function stepStyle(tone: string): CSSProperties {
  return { '--step-color': tone } as CSSProperties
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy(id: string, text: string) {
    const ok = await copyText(text)
    if (ok) setCopied(id)
  }

  return { copied, copy }
}

function useActiveStep(): [string, (id: string) => void] {
  const [active, setActive] = useState<string>(WORKFLOW_STEPS[0]?.id ?? '')

  useEffect(() => {
    const main = document.querySelector('main')
    if (!main) return

    const update = () => {
      const threshold = main.getBoundingClientRect().top + 140
      let current: string = WORKFLOW_STEPS[0]?.id ?? ''
      for (const step of WORKFLOW_STEPS) {
        const node = document.getElementById(step.id)
        if (node && node.getBoundingClientRect().top <= threshold) current = step.id
      }
      setActive(current)
    }

    update()
    main.addEventListener('scroll', update, { passive: true })
    return () => main.removeEventListener('scroll', update)
  }, [])

  return [active, setActive]
}

function CopyButton({
  id,
  text,
  copied,
  onCopy,
}: {
  id: string
  text: string
  copied: boolean
  onCopy: (id: string, text: string) => void
}) {
  return (
    <button
      id={`copy-${id}`}
      type="button"
      className="workflow-copy"
      data-copied={copied}
      aria-label={copied ? '已复制' : '复制'}
      onClick={() => onCopy(id, text)}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? '已复制' : '复制'}
    </button>
  )
}

function CodeBlock({
  id,
  label,
  code,
  copied,
  onCopy,
  wrap = false,
}: {
  id: string
  label: string
  code: string
  copied: string | null
  onCopy: (id: string, text: string) => void
  wrap?: boolean
}) {
  return (
    <div className="workflow-code">
      <div className="workflow-code-head">
        <span>{label}</span>
        <CopyButton id={id} text={code} copied={copied === id} onCopy={onCopy} />
      </div>
      <pre className={wrap ? 'workflow-code-wrap' : undefined}>{code}</pre>
    </div>
  )
}

function StepSection({ step, children }: { step: WorkflowStep; children: ReactNode }) {
  return (
    <section id={step.id} className="workflow-step" style={stepStyle(step.tone)}>
      <header className="workflow-step-head">
        <span className="workflow-step-num">{step.index}</span>
        <div className="min-w-0">
          <h2 className="workflow-step-title">{step.title}</h2>
          <p className="workflow-step-sub">
            {step.short} · {step.estimate}
          </p>
        </div>
        <span className="ml-auto hidden shrink-0 text-ink-3 sm:block" aria-hidden="true">
          {STEP_ICONS[step.id]}
        </span>
      </header>
      <div className="workflow-step-body">{children}</div>
    </section>
  )
}

function SpecTable({ rows }: { rows: typeof LAYOUT_SPECS }) {
  return (
    <div className="workflow-table-wrap">
      <table className="workflow-table">
        <thead>
          <tr>
            <th>项目</th>
            <th>值</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <td>{row.label}</td>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CheckItem({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="workflow-check">
      <Check className="h-3.5 w-3.5" />
      <div>
        <b>{title}</b>
        {children}
      </div>
    </div>
  )
}

export function WorkflowGuide() {
  const { copied, copy } = useCopy()
  const [active, setActive] = useActiveStep()

  function jumpTo(id: string) {
    setActive(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const steps = WORKFLOW_STEPS

  return (
    <div className="workflow-page">
      <section className="workflow-hero">
        <div className="workflow-hero-card">
          <div>
            <p className="workflow-kicker">Workflow · 复古博物图鉴</p>
            <h2 className="workflow-hero-title">先定版式，再定风格，最后统一字号</h2>
            <p className="workflow-hero-copy">
              这套流程把“画得好看”拆成可检查的参数：画布、单格位置、边距、字号和颜色都从参考笔记实测而来，后续每张图复用同一套模板。
            </p>
          </div>
          <div className="workflow-stats">
            <div className="workflow-stat">
              <strong>1080×1408</strong>
              <span>画布</span>
            </div>
            <div className="workflow-stat">
              <strong>1025×668</strong>
              <span>单格外框</span>
            </div>
            <div className="workflow-stat">
              <strong>56px</strong>
              <span>标题字号</span>
            </div>
            <div className="workflow-stat">
              <strong>33px</strong>
              <span>两格间距</span>
            </div>
          </div>
        </div>

        <div className="workflow-examples">
          <figure className="workflow-example">
            <img src="/workflow/01.jpg" alt="复古图鉴版成图 01：焦虑与行动" />
            <figcaption className="workflow-example-caption">
              <b>01</b>
              <span>焦虑与行动</span>
            </figcaption>
          </figure>
          <figure className="workflow-example">
            <img src="/workflow/02.jpg" alt="复古图鉴版成图 02：情绪与转移" />
            <figcaption className="workflow-example-caption">
              <b>02</b>
              <span>情绪与转移</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <section aria-label="流程总览" className="mt-7">
        <p className="workflow-section-label">流程总览 · {steps.length} 步</p>
        <div className="workflow-pipeline">
          {steps.map((step) => (
            <button
              key={step.id}
              type="button"
              className="workflow-pipeline-item"
              style={stepStyle(step.tone)}
              onClick={() => jumpTo(step.id)}
            >
              <b>{step.index}</b>
              <span>{step.title}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="workflow-body">
        <nav aria-label="步骤导航" className="workflow-toc">
          <p className="workflow-section-label">步骤</p>
          <div className="workflow-toc-list">
            {steps.map((step) => (
              <button
                key={step.id}
                type="button"
                className="workflow-toc-item"
                style={stepStyle(step.tone)}
                data-active={active === step.id}
                onClick={() => jumpTo(step.id)}
              >
                <b>{step.index}</b>
                <span>{step.title}</span>
              </button>
            ))}
          </div>
        </nav>

        <nav className="workflow-toc-mobile" aria-label="步骤导航">
          {steps.map((step) => (
            <button key={step.id} type="button" className="workflow-chip" onClick={() => jumpTo(step.id)}>
              {step.index} {step.title}
            </button>
          ))}
        </nav>

        <div className="workflow-steps">
          <StepSection step={steps[0]}>
            <p className="workflow-prose">
              先把“这是谁的文案”查清楚。用 <code>ego-browser</code>{' '}
              打开短链，从页面状态里取笔记数据：标题、正文、作者、发布时间、图片列表和互动数；下载图片后逐张转录两格文字。
            </p>
            <ul className="workflow-list">
              <li className="workflow-list-item">
                站内搜索同一句或同一标题，按笔记 ID 前 8 位十六进制解出时间戳，排出时间线，找到最早版本。
              </li>
              <li className="workflow-list-item">
                示例结论：目标笔记 <span className="whitespace-nowrap">2026-12-22</span> 发布；完整版最早见于{' '}
                <strong>
                  @福姥爷 <span className="whitespace-nowrap">2026-12-10</span>
                </strong>
                ；更早的 <span className="whitespace-nowrap">2026-09-27</span> 和{' '}
                <span className="whitespace-nowrap">2026-10-08</span> 分别是前后半段。
              </li>
              <li className="workflow-list-item">
                产出：来源表、原文 26
                条文案、能否二创的判断。不要把原图直接当素材，重新画角色和版面，并在发布时标注灵感来源。
              </li>
            </ul>
            <p className="workflow-prose">
              示例参考笔记：
              <a
                className="text-accent hover:underline"
                href="https://xhslink.com/o/1irExnBuWl8"
                target="_blank"
                rel="noreferrer"
              >
                xhslink.com/o/1irExnBuWl8
              </a>
            </p>
          </StepSection>

          <StepSection step={steps[1]}>
            <p className="workflow-prose">
              对参考笔记的 13 张图逐张测量，不靠目测。用 <code>ffmpeg</code> 导出 rawvideo，Python
              统计暗像素长线，找出每张图的边框外缘，取多数一致的那组坐标。
            </p>
            <SpecTable rows={LAYOUT_SPECS.slice(0, 6)} />
            <p className="workflow-prose">
              把这组坐标写死进模板。后续每张图都按同一套坐标合成，不跟着模型每次画的边框跑。
            </p>
          </StepSection>

          <StepSection step={steps[2]}>
            <p className="workflow-prose">
              风格名：<strong>复古博物图鉴 / 老百科全书插图</strong>（Vintage Natural History / Antique Encyclopedia
              Plate）。拆成可以写进提示词的六件事：
            </p>
            <ul className="workflow-list">
              <li className="workflow-list-item">
                <strong>纸张</strong>：做旧羊皮纸，米黄偏赭，带纤维、污点、磨损。
              </li>
              <li className="workflow-list-item">
                <strong>边框</strong>：棕黑色双线古典框，方角，带轻微手绘抖动。
              </li>
              <li className="workflow-list-item">
                <strong>字体</strong>：吸管体，深棕色，直接叠在满版插画顶部居中，加浅色细描边/柔光。
              </li>
              <li className="workflow-list-item">
                <strong>线条</strong>：细密棕黑墨线，交叉排线和点刻阴影。
              </li>
              <li className="workflow-list-item">
                <strong>颜色</strong>：赭石、芥末黄、灰蓝、薰衣草紫、鼠尾草绿、砖红、旧金。
              </li>
              <li className="workflow-list-item">
                <strong>构图</strong>：奇珍柜式物件拼贴，轻微立体感和投影，彼此错落叠放。
              </li>
            </ul>
            <p className="workflow-prose">
              反例也要写进提示词：不要扁平矢量、不要光泽 3D、不要明亮饱和色、不要现代极简。
            </p>
          </StepSection>

          <StepSection step={steps[3]}>
            <p className="workflow-prose">三张参考图各管一件事，不要混在一起：</p>
            <div className="workflow-checks">
              <CheckItem title="角色参考 ref/dolphin.png">
                蓝色小海豚：大蓝眼睛、白肚皮、印蓝色小海豚的白色纸尿裤、蓝鳍和尾巴。
              </CheckItem>
              <CheckItem title="风格参考 ref/style_ref_clean.png">
                从参考图裁掉标题、署名和带字区域，只给模型看墨线、淡彩和纸张。
              </CheckItem>
              <CheckItem title="画布底 parchment_canvas.png">1080×1408 羊皮纸底，调色到接近单格边缘的纸色。</CheckItem>
            </div>
            <CodeBlock
              id="tree"
              label="目录结构"
              code={TREE_SNIPPET}
              copied={copied}
              onCopy={(id, text) => void copy(id, text)}
            />
          </StepSection>

          <StepSection step={steps[4]}>
            <p className="workflow-prose">
              一格一调，不一次生成整张。模型 <code>gpt-image-2.6</code>，接口 <code>/v1/images/edits</code>，尺寸{' '}
              <code>3840×2560</code>，<code>n=1</code>，参考图 2–3 张。
            </p>
            <ul className="workflow-list">
              <li className="workflow-list-item">每张只画一个格，画面里不出现任何文字。</li>
              <li className="workflow-list-item">插画铺满整格，顶部约 20% 保持简洁背景供后期叠标题。</li>
              <li className="workflow-list-item">单张约 50–75 秒，可 2 张并行。</li>
            </ul>
            <CodeBlock
              id="curl"
              label="curl · 单格生成"
              code={CURL_SNIPPET}
              copied={copied}
              onCopy={(id, text) => void copy(id, text)}
            />
            <CodeBlock
              id="prompt"
              label="提示词模板"
              code={PROMPT_TEMPLATE}
              copied={copied}
              onCopy={(id, text) => void copy(id, text)}
              wrap
            />
          </StepSection>

          <StepSection step={steps[5]}>
            <p className="workflow-prose">
              先检测每张单格的边框外缘 bbox，用 <code>ffmpeg</code> 裁到外缘，再缩放到 1025×668；然后叠到 1080×1408
              画布上，上格固定在 <code>(30,19)</code>，下格固定在 <code>(30,719)</code>。
            </p>
            <CodeBlock
              id="ffmpeg"
              label="ffmpeg · 裁切与合成"
              code={FFMPEG_SNIPPET}
              copied={copied}
              onCopy={(id, text) => void copy(id, text)}
            />
            <p className="workflow-prose">这样即使模型每次画的边框有偏移，最终成图的格子位置也完全一致。</p>
          </StepSection>

          <StepSection step={steps[6]}>
            <p className="workflow-prose">
              标题不交给模型画。用 Pillow 叠加吸管体（<code>XiguanTi-8821.otf</code>，回退 <code>Songti SC</code>
              ），固定 <code>56px</code>（封面 <code>78px</code>），颜色 <code>#3B2A1E</code>，标题顶端固定距格顶{' '}
              <code>39px</code>（封面 <code>60px</code>），直接叠在满版插画上并加浅色细描边/柔光，左右按墨迹水平居中。
            </p>
            <ul className="workflow-list">
              <li className="workflow-list-item">长标题保持 56px 换行，不缩小字号。</li>
              <li className="workflow-list-item">
                用 <code>font.getbbox</code> 计算水平居中与垂直位置。
              </li>
            </ul>
            <CodeBlock
              id="pillow"
              label="Pillow · 标题叠加"
              code={PILLOW_SNIPPET}
              copied={copied}
              onCopy={(id, text) => void copy(id, text)}
            />
          </StepSection>

          <StepSection step={steps[7]}>
            <p className="workflow-prose">先量，再看。程序和目视各查一遍。</p>
            <div className="workflow-checks">
              <CheckItem title="边框坐标">左右暗线落在 x=30..1054；上格 y=19..686；下格 y=719..1386。</CheckItem>
              <CheckItem title="标题字高">
                标题统一 56px（实测单行字高约 50px，封面 78px/70px），直接叠在满版插画上，顶端固定距格顶 39px（封面
                60px）。
              </CheckItem>
              <CheckItem title="文案逐字">与原文一致，不加字、不改写、不多句号。</CheckItem>
              <CheckItem title="泄漏检查">画面里没有参考图文字、署名、品牌、水印或 logo。</CheckItem>
              <CheckItem title="角色一致">蓝眼睛、白肚皮、纸尿裤小海豚、蓝鳍尾巴；四格画法一致。</CheckItem>
              <CheckItem title="目视检查">羊皮纸、双线框、墨线排线淡彩、上下双格完整。</CheckItem>
            </div>
            <div className="workflow-note">
              <b>失败处理：</b>只重跑出问题的那一格，不整批重来。
            </div>
          </StepSection>

          <StepSection step={steps[8]}>
            <p className="workflow-prose">
              每套图打包给下一个人能直接复现：成图、预览、压缩包、文案清单、生成记录和提示词。
            </p>
            <ul className="workflow-list">
              <li className="workflow-list-item">
                <code>final/*.png</code>：1080×1408 成图。
              </li>
              <li className="workflow-list-item">
                <code>final/预览_contact.jpg</code>：两张并排的预览拼图。
              </li>
              <li className="workflow-list-item">
                <code>*.zip</code>：整包下载。
              </li>
              <li className="workflow-list-item">
                <code>文案清单.md</code>：两格文案 + 版式字体规范。
              </li>
              <li className="workflow-list-item">
                <code>生成记录.md</code>：模型、接口、参考图、尺寸、坐标和提示词。
              </li>
            </ul>
            <p className="workflow-prose">后续 03–13 复用同一模板、同一字号；长标题两行时仍用 56px。</p>
          </StepSection>

          <section id="specs" className="workflow-step" style={stepStyle('var(--stage-analyze)')}>
            <header className="workflow-step-head">
              <span className="workflow-step-num">SPEC</span>
              <div className="min-w-0">
                <h2 className="workflow-step-title">关键参数总表</h2>
                <p className="workflow-step-sub">复制给别人时，以这张表为准</p>
              </div>
            </header>
            <div className="workflow-step-body">
              <SpecTable rows={LAYOUT_SPECS} />
            </div>
          </section>
        </div>
      </div>

      <section aria-label="常见坑" className="mt-8">
        <p className="workflow-section-label">常见坑</p>
        <div className="workflow-pitfalls">
          {PITFALLS.map((item) => (
            <article key={item.title} className="workflow-pitfall">
              <b>{item.title}</b>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
