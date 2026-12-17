import assert from 'node:assert/strict'
import test from 'node:test'
import { createGrowthDraft } from './types.ts'
import {
  accountVersionOf,
  contentVersionOf,
  isAccountConfirmed,
  isContentConfirmed,
  isNicheConfirmed,
  isNicheFresh,
  isPostsFresh,
  isResearchConfirmed,
  nicheVersionOf,
  referencesVersionOf,
} from './version.ts'

function nicheDraft() {
  return {
    ...createGrowthDraft(),
    nicheInput: 'AI 生产力',
  }
}

function readyDraft() {
  const draft = nicheDraft()
  draft.nicheVersion = nicheVersionOf(draft)
  draft.nicheBrief = {
    niche: 'AI 生产力工具',
    audience: '独立开发者',
    pillars: ['工具测评', '工作流'],
    keywords: ['ai tools', 'productivity'],
    positioning: '帮独立开发者用 AI 少加班',
  }
  draft.nicheConfirmedVersion = draft.nicheVersion
  return draft
}

test('改输入会让定位过期并清除确认', () => {
  const draft = readyDraft()
  assert.equal(isNicheFresh(draft), true)
  const changed = { ...draft, nicheInput: '健身减脂' }
  assert.equal(isNicheFresh(changed), false)
  assert.equal(isNicheConfirmed(changed), false)
})

test('语言切换会让定位和文案版本失效', () => {
  const draft = readyDraft()
  assert.equal(isNicheConfirmed(draft), true)
  const switched = { ...draft, language: 'zh' }
  assert.equal(isNicheConfirmed(switched), false)
  assert.notEqual(contentVersionOf(draft), contentVersionOf(switched))
})

test('账号确认依赖当前定位版本', () => {
  const draft = readyDraft()
  draft.account = {
    displayName: 'AI 省时站',
    username: 'ai_saver',
    bio: '用 AI 少加班',
    logoPrompt: 'minimal bolt logo',
  }
  draft.accountVersion = accountVersionOf(draft)
  draft.accountConfirmedVersion = draft.accountVersion
  assert.equal(isAccountConfirmed(draft), true)
  draft.nicheBrief = { ...draft.nicheBrief, positioning: '改过的定位' }
  assert.equal(isAccountConfirmed(draft), false)
})

test('对标版本只看文本、链接和备注', () => {
  const draft = readyDraft()
  draft.references = [{ id: 'r1', text: '爆款正文', url: '', note: '', analysis: null }]
  const first = referencesVersionOf(draft)
  draft.references[0].analysis = {
    hook: '钩子',
    painPoint: '痛点',
    structure: ['开头'],
    cta: '关注',
    whyViral: ['具体'],
  }
  assert.equal(referencesVersionOf(draft), first)
  draft.references[0].text = '换了正文'
  assert.notEqual(referencesVersionOf(draft), first)
})

test('帖子版本与确认绑定上游内容版本', () => {
  const draft = readyDraft()
  draft.account = {
    displayName: 'AI 省时站',
    username: 'ai_saver',
    bio: '用 AI 少加班',
    logoPrompt: 'minimal bolt logo',
  }
  draft.accountVersion = accountVersionOf(draft)
  draft.accountConfirmedVersion = draft.accountVersion
  draft.references = [
    {
      id: 'r1',
      text: '爆款正文',
      url: '',
      note: '',
      analysis: {
        hook: '钩子',
        painPoint: '痛点',
        structure: ['开头'],
        cta: '关注',
        whyViral: ['具体'],
      },
    },
  ]
  draft.researchSummary = ['共性一']
  draft.researchVersion = referencesVersionOf(draft)
  draft.researchConfirmedVersion = draft.researchVersion
  assert.equal(isResearchConfirmed(draft), true)

  const version = contentVersionOf(draft)
  draft.posts = [
    {
      id: 'p1',
      referenceId: 'r1',
      hook: 'hook',
      caption: 'caption',
      tags: ['ai'],
      cta: 'follow',
      imagePrompt: 'prompt',
      imageId: null,
      imageStatus: 'idle',
      imageError: null,
      contentVersion: version,
    },
  ]
  assert.equal(isPostsFresh(draft), true)
  assert.equal(isContentConfirmed(draft), false)
  draft.confirmedContentVersion = version
  assert.equal(isContentConfirmed(draft), true)
  draft.postCount = 9
  assert.equal(isContentConfirmed(draft), true)
  draft.researchSummary = ['共性改了']
  assert.equal(isContentConfirmed(draft), false)
  assert.equal(isPostsFresh(draft), false)
})
