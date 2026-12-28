import assert from 'node:assert/strict'
import test from 'node:test'
import { unzipSync } from 'fflate'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '/api/relay/v1', model: 'gpt-image-2.6', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const { buildRedrawPackageZip } = await import('./package.ts')
const { createDefaultDraft } = await import('./draft.ts')
const { fallbackPublishPlan } = await import('./publish.ts')

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function makeDraft() {
  return {
    ...createDefaultDraft(),
    historyId: 'h1',
    draftId: 'redraw:h1',
    copy: [{ index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' }],
    source: {
      platform: 'xhs',
      url: 'https://xhslink.com/o/demo',
      resolvedUrl: '',
      contentId: 'demo',
      title: '心理学上有一个真相',
      author: '演示作者',
      authorId: '',
      publishedAt: '',
      stats: {},
      tags: ['心理学'],
      caption: '',
      imageUrls: [],
      coverUrl: '',
      videoUrl: '',
    },
  }
}

async function filesOf(blob) {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()))
}

test('没有成图时拒绝打包', async () => {
  await assert.rejects(
    () =>
      buildRedrawPackageZip({
        draft: makeDraft(),
        characterRefCount: 0,
        composed: {},
        composedQa: {},
        cover: {},
        panelStatus: {},
      }),
    /没有可导出的成图/,
  )
})

test('无封面打包：内容图、报告、9 平台文件与 manifest 齐全', async () => {
  const built = await buildRedrawPackageZip({
    draft: makeDraft(),
    characterRefCount: 1,
    composed: { 0: PNG },
    composedQa: {},
    cover: {},
    panelStatus: { 0: { top: '成功', bottom: '成功' } },
    exportedAt: '2026-12-27T00:00:00.000Z',
  })
  assert.equal(built.imageCount, 1)
  assert.ok(built.filename.endsWith('_1图_20261227-0102.zip') || built.filename.includes('_1图_'))
  assert.ok(built.warnings.includes('封面未生成：交付包只含内容图'))
  const files = await filesOf(built.blob)
  const names = Object.keys(files).sort()
  assert.ok(names.includes('images/01.png'))
  assert.ok(!names.includes('images/00-cover.png'))
  assert.ok(!names.includes('images/cover.png'))
  assert.ok(!names.includes('prompts/cover.txt'))
  assert.ok(names.includes('publish/xhs/title.txt'))
  assert.ok(names.includes('publish/cover-plan.json'))
  assert.ok(names.includes('reports/qa-report.md'))
  assert.ok(names.includes('specs/layout-spec.json'))
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  assert.equal(manifest.imageCount, 1)
  assert.equal(manifest.cover, false)
  assert.ok(manifest.files.includes('images/01.png'))
  assert.ok(manifest.files.includes('manifest.json'))
})

test('含封面打包：00-cover.png 排首位、封面提示词与 imageCount=2', async () => {
  const built = await buildRedrawPackageZip({
    draft: makeDraft(),
    characterRefCount: 1,
    composed: { 0: PNG },
    composedQa: {},
    cover: { composed: PNG, qa: null, prompt: '封面提示词' },
    panelStatus: { 0: { top: '成功', bottom: '成功' } },
    exportedAt: '2026-12-27T00:00:00.000Z',
  })
  assert.equal(built.imageCount, 2)
  assert.ok(!built.warnings.includes('封面未生成：交付包只含内容图'))
  const files = await filesOf(built.blob)
  assert.equal(Object.keys(files)[0], 'images/00-cover.png')
  assert.ok(files['images/00-cover.png'])
  assert.ok(!files['images/cover.png'])
  assert.equal(new TextDecoder().decode(files['prompts/cover.txt']), '封面提示词')
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  assert.equal(manifest.imageCount, 2)
  assert.equal(manifest.cover, true)
  assert.equal(manifest.files[0], 'images/00-cover.png')
  const qa = new TextDecoder().decode(files['reports/qa-report.md'])
  assert.ok(qa.includes('封面自动检查'))
})

test('粘贴文案任务：导出标题用 textSource 标题，manifest inputType=text', async () => {
  const baseDraft = {
    ...makeDraft(),
    source: null,
    url: '',
    textSource: { title: '停止内耗的真相', rawText: '这是粘贴的完整文案原文。' },
  }
  const plan = fallbackPublishPlan(baseDraft.copy, null)
  const draft = {
    ...baseDraft,
    publish: {
      platforms: plan.platforms,
      cover: plan.cover,
      seriesTag: plan.seriesTag,
      activePlatform: 'xhs',
      generatedAt: '2026-12-28T00:00:00.000Z',
      model: 'm',
      warnings: [],
    },
  }
  const built = await buildRedrawPackageZip({
    draft,
    characterRefCount: 0,
    composed: { 0: PNG },
    composedQa: {},
    cover: {},
    panelStatus: { 0: { top: '成功', bottom: '成功' } },
    exportedAt: '2026-12-28T00:00:00.000Z',
  })
  assert.ok(built.filename.includes('停止内耗的真相'))
  assert.ok(!built.filename.includes('未命名'))
  const files = await filesOf(built.blob)
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  assert.equal(manifest.title, '停止内耗的真相')
  assert.equal(manifest.inputType, 'text')
  assert.equal(manifest.textSource.title, '停止内耗的真相')
  assert.equal(manifest.stale.panels.length, 2)
  assert.equal(manifest.stale.publish, true)
  assert.ok(built.warnings.some((warning) => warning.includes('缺少生成快照')))
  const source = new TextDecoder().decode(files['reports/source-analysis.md'])
  assert.ok(source.includes('## 输入文案'))
  assert.ok(source.includes('这是粘贴的完整文案原文。'))
  const qa = new TextDecoder().decode(files['reports/qa-report.md'])
  assert.ok(qa.includes('## 生成快照与过期检查'))
})

test('链接提炼任务：导出标题用链接 source 标题，manifest inputType=link 且含 textSource', async () => {
  const baseDraft = {
    ...makeDraft(),
    textSource: { title: '备用标题', rawText: '标题\n正文\n#标签\nOCR 文字' },
  }
  const built = await buildRedrawPackageZip({
    draft: baseDraft,
    characterRefCount: 0,
    composed: { 0: PNG },
    composedQa: {},
    cover: {},
    panelStatus: { 0: { top: '成功', bottom: '成功' } },
    exportedAt: '2026-12-28T00:00:00.000Z',
  })
  assert.ok(built.filename.includes('心理学上有一个真相'))
  const files = await filesOf(built.blob)
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  assert.equal(manifest.inputType, 'link')
  assert.equal(manifest.title, '心理学上有一个真相')
  assert.equal(manifest.textSource.title, '备用标题')
  assert.ok(manifest.textSource.chars > 0)
  const source = new TextDecoder().decode(files['reports/source-analysis.md'])
  assert.ok(source.includes('## 输入文案'))
  assert.ok(source.includes('OCR 文字'))
})
