import assert from 'node:assert/strict'
import test from 'node:test'
import {
  linkProjectKey,
  normalizeLinkUrl,
  pickProjectWinners,
  projectKeyOfRecord,
  resolveLinkProjectTarget,
} from './project-key.ts'

test('contentId wins over different short links', () => {
  const a = linkProjectKey({ platform: 'douyin', contentId: '123', url: 'https://v.douyin.com/a/' })
  const b = linkProjectKey({ platform: 'douyin', contentId: '123', url: 'https://v.douyin.com/b/' })
  assert.equal(a, b)
  assert.equal(a, 'douyin:123')
})

test('falls back to resolved url without tracking params', () => {
  const a = linkProjectKey({
    platform: 'xhs',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1?xsec_token=abc&xsec_source=pc#comments',
    url: 'https://xhslink.com/o/1',
  })
  const b = linkProjectKey({
    platform: 'xhs',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1?xsec_token=def',
    url: 'https://xhslink.com/o/2',
  })
  assert.equal(a, b)
  assert.equal(a, 'xhs:https://www.xiaohongshu.com/explore/1')
})

test('platform separates otherwise identical ids', () => {
  assert.notEqual(
    linkProjectKey({ platform: 'xhs', contentId: '1', url: '' }),
    linkProjectKey({ platform: 'douyin', contentId: '1', url: '' }),
  )
})

test('normalizes trailing slash and hash', () => {
  assert.equal(normalizeLinkUrl('https://v.douyin.com/abc/#x'), 'https://v.douyin.com/abc')
})

function record(id, updatedAt, contentId, title = '', images = 0) {
  return {
    id,
    updatedAt,
    createdAt: updatedAt - 10,
    draft: {
      platform: 'douyin',
      url: `https://v.douyin.com/${id}/`,
      source: {
        platform: 'douyin',
        contentId,
        resolvedUrl: `https://www.douyin.com/note/${contentId}`,
        title,
        imageUrls: Array.from({ length: images }, (_, index) => `https://img/${index}`),
      },
    },
  }
}

test('pickProjectWinners keeps the latest record per project', () => {
  const older = record('a', 100, '777', '旧标题')
  const newer = record('b', 200, '777', '新标题')
  const other = record('c', 150, '888')
  const { keep, remove } = pickProjectWinners([older, newer, other])
  assert.deepEqual(keep.map((item) => item.id).sort(), ['b', 'c'])
  assert.deepEqual(
    remove.map((item) => item.id),
    ['a'],
  )
})

test('pickProjectWinners prefers the more complete record on ties', () => {
  const sparse = record('a', 200, '777')
  const complete = record('b', 200, '777', '有标题', 3)
  const { keep, remove } = pickProjectWinners([sparse, complete])
  assert.equal(keep[0]?.id, 'b')
  assert.deepEqual(
    remove.map((item) => item.id),
    ['a'],
  )
})

test('projectKeyOfRecord reads source contentId', () => {
  assert.equal(projectKeyOfRecord(record('a', 1, '999')), 'douyin:999')
})

test('pickProjectWinners prefers the more complete record over a newer sparse one', () => {
  const sparse = record('sparse', 300, '777')
  const base = record('complete', 100, '777', '有标题', 2)
  const complete = {
    ...base,
    draft: {
      ...base.draft,
      noteContent: {},
      analysis: {},
      translation: {},
      imagePlan: [{}],
      enImagePlan: [{}],
    },
  }
  const { keep } = pickProjectWinners([sparse, complete])
  assert.equal(keep[0]?.id, 'complete')
})

test('pickProjectWinners keeps a project with content over a newer empty one', () => {
  const empty = {
    id: 'empty',
    updatedAt: 300,
    createdAt: 250,
    draft: { platform: 'douyin', url: 'https://v.douyin.com/x/', source: null },
  }
  const filled = record('filled', 100, '777', '有内容', 2)
  const { keep, remove } = pickProjectWinners([empty, filled])
  assert.equal(keep[0]?.id, 'filled')
  assert.deepEqual(
    remove.map((item) => item.id),
    ['empty'],
  )
})

function targetDraft(overrides = {}) {
  return {
    id: 'current',
    createdAt: '2026-01-01T00:00:00.000Z',
    projectName: '',
    url: 'https://v.douyin.com/old/',
    source: null,
    noteContent: null,
    imagePlan: [],
    enImagePlan: [],
    ...overrides,
  }
}

function targetRecord(id, url, createdAt = '2026-01-02T00:00:00.000Z', projectName = '') {
  return { id, draft: { createdAt, projectName, url, source: { resolvedUrl: url } } }
}

test('resolveLinkProjectTarget reuses the current project when the url is unchanged', () => {
  const current = targetDraft({ source: { resolvedUrl: 'https://v.douyin.com/same/' } })
  const target = resolveLinkProjectTarget({ draft: current, url: 'https://v.douyin.com/same/', history: [] })
  assert.equal(target.id, 'current')
  assert.equal(target.fromHistory, false)
})

test('resolveLinkProjectTarget creates a new id when the url changes', () => {
  const current = targetDraft({ source: { resolvedUrl: 'https://v.douyin.com/old/' } })
  const target = resolveLinkProjectTarget({ draft: current, url: 'https://v.douyin.com/new/', history: [] })
  assert.notEqual(target.id, 'current')
  assert.equal(target.fromHistory, false)
})

test('resolveLinkProjectTarget reuses a history project for the same url', () => {
  const current = targetDraft({ source: { resolvedUrl: 'https://v.douyin.com/old/' } })
  const history = [targetRecord('hit', 'https://v.douyin.com/new/', '2026-01-03T00:00:00.000Z', '项目名')]
  const target = resolveLinkProjectTarget({
    draft: current,
    url: 'https://v.douyin.com/new/?from=share',
    history,
  })
  assert.equal(target.id, 'hit')
  assert.equal(target.projectName, '项目名')
  assert.equal(target.fromHistory, true)
})

test('resolveLinkProjectTarget reuses the empty current id when nothing matches', () => {
  const target = resolveLinkProjectTarget({
    draft: targetDraft(),
    url: 'https://v.douyin.com/new/',
    history: [],
  })
  assert.equal(target.id, 'current')
  assert.equal(target.fromHistory, false)
})
