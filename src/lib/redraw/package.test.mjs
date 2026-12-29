import assert from 'node:assert/strict'
import test from 'node:test'
import { unzipSync } from 'fflate'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '/api/relay/v1', model: 'gpt-image-2.6', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const { buildRedrawPackageZip } = await import('./package.ts')
const { createDefaultDraft } = await import('./draft.ts')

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
  const decoder = new TextDecoder()
  const coverPlan = JSON.parse(decoder.decode(files['publish/cover-plan.json']))
  assert.equal('subtitle' in coverPlan, false)
  const layoutSpec = JSON.parse(decoder.decode(files['specs/layout-spec.json']))
  assert.equal(layoutSpec.title.fontSize, 56)
  assert.equal(layoutSpec.cover.title.fontSize, 78)
  assert.equal('subtitle' in layoutSpec.cover, false)
  const manifest = JSON.parse(decoder.decode(files['manifest.json']))
  assert.equal(manifest.inputType, 'link')
  assert.equal('textSource' in manifest, false)
  assert.equal(manifest.imageCount, 1)
  assert.equal(manifest.cover, false)
  assert.ok(manifest.files.includes('images/01.png'))
  assert.ok(manifest.files.includes('manifest.json'))
})

test('一句话起稿打包：标题取输入原句，manifest 标记 question 且来源报告写入输入', async () => {
  const draft = {
    ...makeDraft(),
    source: null,
    question: '为什么越睡越累？',
    copy: [
      {
        index: 0,
        top: '为什么越睡越累',
        bottom: '不是睡得少，是睡前一直想事',
        origin: 'question',
        sourceLayout: 'text',
      },
    ],
  }
  const built = await buildRedrawPackageZip({
    draft,
    characterRefCount: 0,
    composed: { 0: PNG },
    composedQa: {},
    cover: {},
    panelStatus: { 0: { top: '成功', bottom: '成功' } },
    exportedAt: '2026-12-27T00:00:00.000Z',
  })
  assert.ok(built.filename.includes('为什么越睡越累'))
  const files = await filesOf(built.blob)
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
  assert.equal(manifest.inputType, 'question')
  assert.equal(manifest.question, '为什么越睡越累？')
  assert.equal(manifest.source, null)
  const source = new TextDecoder().decode(files['reports/source-analysis.md'])
  assert.ok(source.includes('- 来源：一句话起稿'))
  assert.ok(source.includes('- 输入：为什么越睡越累？'))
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
