import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import type { RedrawTimelineState } from '@/lib/redraw/timeline'

export function RedrawTimeline({ timeline }: { timeline: RedrawTimelineState }) {
  const navRef = useRef<HTMLElement | null>(null)
  const dotRefs = useRef<Array<HTMLSpanElement | null>>([])
  const [measured, setMeasured] = useState(false)
  const stepCount = timeline.steps.length

  const measure = useCallback(() => {
    const nav = navRef.current
    if (!nav) return
    const dots: HTMLSpanElement[] = []
    for (let index = 0; index < stepCount; index += 1) {
      const element = dotRefs.current[index]
      if (element) dots.push(element)
    }
    if (dots.length !== stepCount || dots.length === 0) return
    const navRect = nav.getBoundingClientRect()
    const first = dots[0]?.getBoundingClientRect()
    const last = dots[dots.length - 1]?.getBoundingClientRect()
    if (!first || !last) return
    const active = dots[Math.min(timeline.activeIndex, dots.length - 1)]?.getBoundingClientRect() ?? first
    const horizontal = window.matchMedia('(max-width: 1099px)').matches
    if (horizontal) {
      const start = first.left + first.width / 2 - navRect.left
      const end = last.left + last.width / 2 - navRect.left
      const activeCenter = active.left + active.width / 2 - navRect.left
      const length = Math.max(0, end - start)
      nav.style.setProperty('--rdx-rail-start', `${start}px`)
      nav.style.setProperty('--rdx-rail-cross', `${first.top + first.height / 2 - navRect.top}px`)
      nav.style.setProperty('--rdx-rail-length', `${length}px`)
      nav.style.setProperty('--rdx-fill-length', `${timeline.allDone ? length : Math.max(0, activeCenter - start)}px`)
    } else {
      const start = first.top + first.height / 2 - navRect.top
      const end = last.top + last.height / 2 - navRect.top
      const activeCenter = active.top + active.height / 2 - navRect.top
      const length = Math.max(0, end - start)
      nav.style.setProperty('--rdx-rail-start', `${start}px`)
      nav.style.setProperty('--rdx-rail-cross', `${first.left + first.width / 2 - navRect.left}px`)
      nav.style.setProperty('--rdx-rail-length', `${length}px`)
      nav.style.setProperty('--rdx-fill-length', `${timeline.allDone ? length : Math.max(0, activeCenter - start)}px`)
    }
    setMeasured(true)
  }, [stepCount, timeline.activeIndex, timeline.allDone])

  useLayoutEffect(() => {
    measure()
  })

  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const observer = new ResizeObserver(() => measure())
    observer.observe(nav)
    const list = nav.querySelector('.rdx-timeline-list')
    if (list) observer.observe(list)
    const onResize = () => measure()
    window.addEventListener('resize', onResize)
    if (document.fonts) void document.fonts.ready.then(() => measure())
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [measure])

  function jumpTo(cardId: string) {
    const element = document.getElementById(cardId)
    if (!element) return
    element.scrollIntoView({ block: 'start' })
  }

  return (
    <nav ref={navRef} className={cn('rdx-timeline', measured && 'rdx-timeline-measured')} aria-label="工作流进度">
      <header className="rdx-timeline-head">
        <div className="rdx-timeline-head-top">
          <div className="rdx-timeline-heading">
            <span className="rdx-timeline-eyebrow">WORKFLOW</span>
            <strong>工作进度</strong>
          </div>
          <span className="rdx-timeline-percent">
            {timeline.allDone ? '全部完成' : `${Math.round(timeline.progress * 100)}%`}
          </span>
        </div>
        <div className="rdx-timeline-meter" aria-hidden="true">
          <span style={{ width: `${timeline.progress * 100}%` }} />
        </div>
      </header>

      <div className="rdx-timeline-rail" aria-hidden="true">
        <span className="rdx-timeline-fill" />
      </div>

      <ol className="rdx-timeline-list" onScroll={() => measure()}>
        {timeline.steps.map((step, index) => {
          const active = step.id === timeline.activeId
          const showDetail = step.status === 'active' || step.status === 'busy'
          return (
            <li key={step.id} className={cn('rdx-timeline-item', `rdx-timeline-item-${step.status}`)}>
              <button
                type="button"
                className="rdx-timeline-btn"
                aria-current={active ? 'step' : undefined}
                aria-label={`第 ${step.step} 步 ${step.label}：${step.detail}`}
                title={`跳到「${step.label}」`}
                onClick={() => jumpTo(step.cardId)}
              >
                <span className="rdx-timeline-dot-col" aria-hidden="true">
                  <span
                    ref={(element) => {
                      dotRefs.current[index] = element
                    }}
                    className="rdx-timeline-dot"
                  />
                </span>
                <span className="rdx-timeline-copy">
                  <span className="rdx-timeline-title">
                    <span className="rdx-timeline-step">{step.step}</span>
                    <b>{step.label}</b>
                  </span>
                  {showDetail ? <small className="rdx-timeline-detail">{step.detail}</small> : null}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
