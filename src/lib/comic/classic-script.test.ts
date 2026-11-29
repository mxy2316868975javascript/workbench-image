import { describe, expect, it } from 'vitest'
import {
  buildClassicScriptUserPrompt,
  buildClassicSystemPrompt,
  CLASSIC_MAX_CHARS,
  CLASSIC_SCRIPT_SYSTEM_PROMPT,
  clampClassicPageCount,
  parseClassicScript,
} from './classic-script'

function scriptJson(count = 6): string {
  return JSON.stringify({
    title: '别再拼命焦虑了',
    pages: Array.from({ length: count }, (_, index) => ({
      mode: index % 2 === 0 ? 'contrast' : 'couplet',
      t1: index % 2 === 0 ? '司马懿大运未到的时候' : '人有时运',
      t2: index % 2 === 0 ? '也只能在家装病' : '花有花期',
      source: index % 2 === 0 ? '三国志' : '增广贤文',
      visualA: `上格画面 ${index + 1}：小女孩穿蓝袍站在院子里`,
      visualB: `下格画面 ${index + 1}：小女孩裹着被子躺在床上`,
    })),
    publish: {
      title: '别再拼命焦虑了',
      body: '人有时运，花有花期。先过好今天。别硬撑。',
      tags: ['#人生感悟', '#低谷期', '#拒绝焦虑', '#轻养生', '#照顾好自己', '#相信自己'],
      coverIndex: 0,
    },
  })
}

describe('classic script prompt', () => {
  it('包含两种句式、固定角色、字数与无字画面约束', () => {
    expect(CLASSIC_SCRIPT_SYSTEM_PROMPT).toContain('古今对照')
    expect(CLASSIC_SCRIPT_SYSTEM_PROMPT).toContain('诗句拆句')
    expect(CLASSIC_SCRIPT_SYSTEM_PROMPT).toContain('圆脸古装小女孩')
    expect(CLASSIC_SCRIPT_SYSTEM_PROMPT).toContain(`${CLASSIC_MAX_CHARS}`)
    expect(CLASSIC_SCRIPT_SYSTEM_PROMPT).toContain('不要写任何文字')
  })

  it('用户 Prompt 带页数与原文', () => {
    const prompt = buildClassicScriptUserPrompt({
      sourceText: '人有时运，花有花期。',
      title: '焦虑',
      pageCount: 8,
    })
    expect(prompt).toContain('请输出 8 页')
    expect(prompt).toContain('人有时运，花有花期。')
  })

  it('诗句模式不再带人物池和大运示例', () => {
    const prompt = buildClassicSystemPrompt('couplet')
    expect(prompt).toContain('诗句拆句')
    expect(prompt).toContain('禁止写')
    expect(prompt).not.toContain('人物池')
    expect(prompt).not.toContain('大运未到的时候')
  })

  it('用户 Prompt 带句式、口吻、指定人物和参考文案', () => {
    const prompt = buildClassicScriptUserPrompt({
      sourceText: '原文',
      copyMode: 'contrast',
      tone: 'sharp',
      figures: ['韩信', '苏秦'],
      referenceCopy: '司马懿大运未到的时候 / 也只能在家装病',
    })
    expect(prompt).toContain('古今对照')
    expect(prompt).toContain('犀利')
    expect(prompt).toContain('韩信、苏秦')
    expect(prompt).toContain('参考文案')
    expect(prompt).toContain('不要照抄')
  })
})

describe('parseClassicScript', () => {
  it('解析页数、大字、画面与发布兜底', () => {
    const result = parseClassicScript(scriptJson(6))
    expect(result.pages).toHaveLength(6)
    expect(result.pages[0].top.line).toBe('司马懿大运未到的时候')
    expect(result.pages[0].top.captionMode).toBe('contrast')
    expect(result.pages[1].top.captionMode).toBe('couplet')
    expect(result.pages[0].top.visual).toContain('蓝袍')
    expect(result.publish.title).toBe('别再拼命焦虑了')
    expect(result.warnings).toEqual([])
  })

  it('超过 14 字截断并给出 warning', () => {
    const long = '这是一个明显超过十四个字的超长标题句子'
    const raw = JSON.stringify({
      pages: Array.from({ length: 4 }, () => ({
        t1: long,
        t2: '也只能在家装病',
        visualA: '上格画面',
        visualB: '下格画面',
      })),
    })
    const result = parseClassicScript(raw)
    expect(Array.from(result.pages[0].top.line)).toHaveLength(CLASSIC_MAX_CHARS)
    expect(result.warnings.some((item) => item.includes('已截到'))).toBe(true)
  })

  it('缺少画面描述的页直接跳过；少于 4 页报错', () => {
    const raw = JSON.stringify({
      pages: [
        { t1: '上格', t2: '下格', visualA: '', visualB: '下格画面' },
        { t1: '上格', t2: '下格', visualA: '上格画面', visualB: '下格画面' },
      ],
    })
    expect(() => parseClassicScript(raw)).toThrow('至少要 4 页')
  })

  it('目标页数夹在 4-10', () => {
    expect(clampClassicPageCount(2)).toBe(4)
    expect(clampClassicPageCount(12)).toBe(10)
    expect(clampClassicPageCount(undefined)).toBe(6)
    const result = parseClassicScript(scriptJson(10), { pageCount: 12 })
    expect(result.pages).toHaveLength(10)
  })

  it('非法 JSON 直接报错', () => {
    expect(() => parseClassicScript('not json')).toThrow('不是合法 JSON')
  })

  it('古今对照不符合公式时给出 warning', () => {
    const raw = JSON.stringify({
      pages: Array.from({ length: 4 }, () => ({
        mode: 'contrast',
        t1: '龙还没飞起来的时候',
        t2: '先在水底装块石头',
        visualA: '上格画面',
        visualB: '下格画面',
      })),
    })
    const result = parseClassicScript(raw)
    expect(result.warnings.some((item) => item.includes('上格应严格'))).toBe(true)
    expect(result.warnings.some((item) => item.includes('下格应以'))).toBe(true)
  })

  it('严格诗句模式会丢弃历史人物页', () => {
    const raw = JSON.stringify({
      pages: Array.from({ length: 4 }, () => ({
        mode: 'contrast',
        t1: '刘备大运未到的时候',
        t2: '也只能街边卖草鞋',
        visualA: '上格画面',
        visualB: '下格画面',
      })),
    })
    expect(() => parseClassicScript(raw, { copyMode: 'couplet' })).toThrow('严格诗句模式')
  })

  it('诗句缺少出处时给出 warning', () => {
    const raw = JSON.stringify({
      pages: Array.from({ length: 4 }, () => ({
        mode: 'couplet',
        t1: '人有时运',
        t2: '花有花期',
        visualA: '上格画面',
        visualB: '下格画面',
      })),
    })
    const result = parseClassicScript(raw)
    expect(result.warnings.some((item) => item.includes('缺少出处'))).toBe(true)
  })
})
