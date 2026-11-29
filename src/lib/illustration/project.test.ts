import { describe, expect, it } from 'vitest'
import {
  countDoneShots,
  createEmptyProject,
  isPlanStale,
  isShotStale,
  paragraphAt,
  sanitizeProject,
  sanitizeSource,
  shotImageKey,
  shotTaskStatus,
} from './project'
import type { IllustrationShot, TaskRecord } from '../types'

function shot(patch: Partial<IllustrationShot> = {}): IllustrationShot {
  return {
    id: 'shot-1',
    afterParagraph: 1,
    theme: '两个断点',
    coreIdea: '从静态到动态',
    structure: 'Workflow',
    characterAction: '小黑搬规则文件',
    elements: ['传送带'],
    labels: ['规则'],
    updatedAt: 1,
    ...patch,
  }
}

function task(patch: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 't1',
    prompt: 'p',
    params: { size: '1536x1024', quality: 'high', background: 'auto', output_format: 'png' },
    count: 1,
    status: 'completed',
    createdAt: 1,
    imageIds: ['i1'],
    ...patch,
  }
}

describe('createEmptyProject', () => {
  it('默认小黑、自动质检、未命名', () => {
    const project = createEmptyProject(1)
    expect(project.title).toBe('未命名配图')
    expect(project.ip.mode).toBe('xiaohei')
    expect(project.ip.name).toBe('小黑')
    expect(project.useIpReference).toBe(true)
    expect(project.autoQa).toBe(true)
    expect(project.shots).toEqual([])
  })
})

describe('sanitizeProject', () => {
  it('保留合法 shot，丢弃非法结构/空字段，补齐默认值', () => {
    const project = createEmptyProject(1)
    const raw = {
      ...project,
      autoQa: false,
      useIpReference: false,
      shots: [
        shot(),
        { id: 'bad', theme: 'x', structure: '金字塔', coreIdea: 'x', characterAction: 'x', updatedAt: 1 },
        { id: 'empty', theme: '', structure: 'Workflow', coreIdea: '', characterAction: '', updatedAt: 1 },
      ],
    }
    const sanitized = sanitizeProject(raw)
    expect(sanitized?.shots.map((item) => item.id)).toEqual(['shot-1'])
    expect(sanitized?.autoQa).toBe(false)
    expect(sanitized?.useIpReference).toBe(false)
  })

  it('保留小红书来源和风格参考字段', () => {
    const project = createEmptyProject(1)
    const sanitized = sanitizeProject({
      ...project,
      source: {
        kind: 'xhs',
        title: '小红书标题',
        author: '作者',
        url: 'https://www.xiaohongshu.com/explore/abc',
        caption: '笔记正文',
        articleStyle: '克制、分点',
        styleBrief: '左右对比',
      },
    })
    expect(sanitized?.source).toEqual({
      kind: 'xhs',
      title: '小红书标题',
      author: '作者',
      url: 'https://www.xiaohongshu.com/explore/abc',
      caption: '笔记正文',
      articleStyle: '克制、分点',
      styleBrief: '左右对比',
    })
  })

  it('缺少 id 时丢弃整条', () => {
    expect(sanitizeProject({ title: 'x' })).toBeUndefined()
  })

  it('保留合法 ADHD 行动卡，丢弃缺 action 的卡', () => {
    const project = createEmptyProject(1)
    const sanitized = sanitizeProject({
      ...project,
      adhd: {
        scriptGeneratedAt: 5,
        cards: [
          {
            id: 'a1',
            action: '装依赖',
            timeEstimate: '约 5 分钟',
            bullets: ['一', '二', '三', '四', '五', '六'],
            done: 'npm test 能跑',
            updatedAt: 2,
          },
          { id: 'a2', action: '', updatedAt: 3 },
        ],
      },
    })
    expect(sanitized?.adhd?.scriptGeneratedAt).toBe(5)
    expect(sanitized?.adhd?.cards).toHaveLength(1)
    expect(sanitized?.adhd?.cards[0]).toMatchObject({
      id: 'a1',
      action: '装依赖',
      timeEstimate: '约 5 分钟',
      done: 'npm test 能跑',
    })
    // 超过 5 条的要点在清洗时截断
    expect(sanitized?.adhd?.cards[0].bullets).toHaveLength(5)
  })

  it('空 cards 数组保留容器，便于刷新后停在 ADHD 形态', () => {
    const project = createEmptyProject(1)
    const sanitized = sanitizeProject({ ...project, adhd: { template: 'adhd-v1', cards: [] } })
    expect(sanitized?.adhd).toMatchObject({ template: 'adhd-v1', cards: [] })
  })
})

describe('paragraphAt / stale', () => {
  it('0 表示开头，越界夹到最后一段', () => {
    expect(paragraphAt('第一段\n\n第二段', 0)).toBe('')
    expect(paragraphAt('第一段\n\n第二段', 1)).toBe('第一段')
    expect(paragraphAt('第一段\n\n第二段', 9)).toBe('第二段')
  })

  it('正文更新晚于策略生成时间时过期', () => {
    const project = createEmptyProject(1)
    project.shots = [shot()]
    project.planGeneratedAt = 10
    project.articleUpdatedAt = 11
    expect(isPlanStale(project)).toBe(true)
    project.articleUpdatedAt = 9
    expect(isPlanStale(project)).toBe(false)
  })

  it('shot 修改晚于生成时间时过期', () => {
    expect(isShotStale(shot({ generatedAt: 10, updatedAt: 11 }))).toBe(true)
    expect(isShotStale(shot({ generatedAt: 11, updatedAt: 11 }))).toBe(false)
    expect(isShotStale(shot({ updatedAt: 11 }))).toBe(false)
  })
})

describe('任务状态派生', () => {
  it('planned/running/done/failed/cancelled/missing', () => {
    expect(shotTaskStatus(shot(), undefined)).toBe('planned')
    expect(shotTaskStatus(shot({ taskId: 't1' }), undefined)).toBe('missing')
    expect(shotTaskStatus(shot({ taskId: 't1' }), task({ status: 'running' }))).toBe('running')
    expect(shotTaskStatus(shot({ taskId: 't1' }), task({ status: 'completed' }))).toBe('done')
    expect(shotTaskStatus(shot({ taskId: 't1' }), task({ status: 'failed' }))).toBe('failed')
    expect(shotTaskStatus(shot({ taskId: 't1' }), task({ status: 'cancelled' }))).toBe('cancelled')
  })

  it('imageKey 带 doneAt，重试后会变化', () => {
    expect(shotImageKey(task(), { doneAt: 5 })).toBe('t1:i1:5')
    expect(shotImageKey(task(), { doneAt: 6 })).toBe('t1:i1:6')
    expect(shotImageKey(undefined)).toBeUndefined()
  })

  it('统计已完成 shot', () => {
    const project = createEmptyProject(1)
    project.shots = [
      shot({ id: 'a', taskId: 't1' }),
      shot({ id: 'b', taskId: 't2' }),
      shot({ id: 'c' }),
    ]
    const tasks = {
      t1: task({ status: 'completed' }),
      t2: task({ id: 't2', status: 'failed' }),
    }
    expect(countDoneShots(project, tasks)).toBe(1)
  })
})

describe('sanitizeSource', () => {
  it('保留上游引用字段', () => {
    const source = sanitizeSource({
      kind: 'reverse',
      title: '来源',
      planId: 'rp-1',
      planSignature: '签名',
    })
    expect(source?.planId).toBe('rp-1')
    expect(source?.planSignature).toBe('签名')
  })

  it('丢弃非字符串的引用字段，不影响其余来源信息', () => {
    const source = sanitizeSource({
      kind: 'reverse',
      url: 'https://example.com',
      planId: 123,
      planSignature: { value: 'x' },
    })
    expect(source?.planId).toBeUndefined()
    expect(source?.planSignature).toBeUndefined()
    expect(source?.url).toBe('https://example.com')
  })
})

describe('sanitizeClassicComic', () => {
  it('保留古风双格页面与发布文案', () => {
    const project = createEmptyProject(1)
    const sanitized = sanitizeProject({
      ...project,
      classic: {
        template: 'classic-v1',
        pages: [
          {
            id: 'p1',
            top: { line: '人有时运', visual: '小女孩坐在窗边', updatedAt: 1 },
            bottom: { line: '花有花期', visual: '窗台的花开了', updatedAt: 2 },
          },
        ],
        publish: {
          title: '别再焦虑了',
          body: '人有时运，花有花期。',
          tags: ['#人生感悟'],
          coverIndex: 0,
        },
        sceneEra: 'modern',
      },
    })
    expect(sanitized?.classic?.template).toBe('classic-v1')
    expect(sanitized?.classic?.sceneEra).toBe('modern')
    expect(sanitized?.classic?.pages).toHaveLength(1)
    expect(sanitized?.classic?.pages[0].top.line).toBe('人有时运')
    expect(sanitized?.classic?.publish?.title).toBe('别再焦虑了')
  })

  it('没有页面和发布文案时整个 classic 丢弃', () => {
    const project = createEmptyProject(1)
    const sanitized = sanitizeProject({ ...project, classic: { pages: [] } })
    expect(sanitized?.classic).toBeUndefined()
  })
})
