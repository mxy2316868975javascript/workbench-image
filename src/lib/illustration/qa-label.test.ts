import { describe, expect, it } from 'vitest'
import { qaIssueLabel } from './qa-label'

describe('qaIssueLabel', () => {
  it('必过项未通过时加前缀，避免肯定句被读成结论', () => {
    expect(qaIssueLabel({ code: 'must-pass', item: '画面里没有任何文字。' })).toBe(
      '未通过：画面里没有任何文字。',
    )
  })

  it('命中失败信号时加前缀', () => {
    expect(qaIssueLabel({ code: 'failure-signal', item: '画面里出现任何中文。' })).toBe(
      '命中失败信号：画面里出现任何中文。',
    )
  })

  it('其他问题保持原样', () => {
    expect(qaIssueLabel({ code: 'other', item: '颜色偏淡。' })).toBe('颜色偏淡。')
  })
})
