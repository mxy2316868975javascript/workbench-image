import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCopyMarkdown,
  buildGenerationRecordMarkdown,
  buildLayoutSpecJson,
  buildManifestJson,
  buildQaReportMarkdown,
  buildSourceAnalysisMarkdown,
  characterModeLabel,
  imageFileName,
  panelFileStem,
  redrawPackageFilename,
  redrawSlugify,
} from './export.ts'

const data = {
  title: '心理学上有一个真相',
  exportedAt: '2026-12-27T00:00:00.000Z',
  source: {
    platform: 'xhs',
    url: 'https://xhslink.com/o/demo',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/demo',
    contentId: 'demo',
    title: '心理学上有一个真相',
    author: '演示作者',
    authorId: 'author-1',
    publishedAt: '2026-12-22T04:53:37.000Z',
    stats: { likes: 1, collects: 2, comments: 3, shares: 4 },
    tags: ['心理学'],
    caption: '正文',
    imageUrls: ['https://example.com/1.jpg'],
    coverUrl: 'https://example.com/1.jpg',
    videoUrl: '',
  },
  copy: [{ index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' }],
  briefs: [{ index: 0, top: '海豚站在古籍与指南针之间', bottom: '海豚在木桌前翻文件' }],
  prompts: [{ index: 0, top: 'top prompt', bottom: 'bottom prompt' }],
  images: [
    {
      index: 0,
      panelStatus: { top: '成功', bottom: '成功' },
      qa: {
        width: 1080,
        height: 1408,
        border: { ok: true, rows: [], cols: [], issues: [] },
        titles: [],
        issues: [],
      },
    },
  ],
  character: { mode: 'card', label: '豚啵啵', description: '蓝色小海豚' },
  stylePrompt: '复古博物图鉴',
  credit: { originalAuthor: '原作者', originalUrl: 'https://example.com/origin', note: '仅学习' },
  manualQa: { copy: true, character: true, leak: true, visual: false },
  model: 'gpt-image-2.6',
  endpoint: '/api/relay/v1',
  warnings: ['第 2 张文案识别失败'],
}

test('文件名与路径规则', () => {
  assert.equal(redrawSlugify('  心理学 / 上有一个真相  '), '心理学-上有一个真相')
  assert.equal(
    redrawPackageFilename('心理学上有一个真相', 13, new Date(2026, 11, 27, 1, 2)),
    '复古图鉴版_心理学上有一个真相_13图_20261227-0102.zip',
  )
  assert.equal(imageFileName(0), '01.png')
  assert.equal(panelFileStem(11, 'bottom'), '12_bottom')
  assert.equal(characterModeLabel('text'), '文字描述生成')
})

test('版式参数 JSON 包含固定模板', () => {
  const spec = JSON.parse(buildLayoutSpecJson())
  assert.equal(spec.canvas.width, 1080)
  assert.equal(spec.panel.width, 1025)
  assert.equal(spec.positions.bottom.y, 719)
  assert.equal(spec.title.fontSize, 66)
})

test('文案清单与来源分析包含关键字段', () => {
  const copy = buildCopyMarkdown(data)
  assert.ok(copy.includes('心理学上有一个真相'))
  assert.ok(copy.includes('只要你把该做的事情做了'))
  const source = buildSourceAnalysisMarkdown(data)
  assert.ok(source.includes('小红书'))
  assert.ok(source.includes('演示作者'))
  assert.ok(source.includes('原作者'))
})

test('QA 报告与生成记录写出人工与自动检查', () => {
  const qa = buildQaReportMarkdown(data)
  assert.ok(qa.includes('[x] 文案与原文一致'))
  assert.ok(qa.includes('[ ] 目视检查通过'))
  assert.ok(qa.includes('| 01 | 1080×1408 | 通过 |'))
  const record = buildGenerationRecordMarkdown(data)
  assert.ok(record.includes('gpt-image-2.6'))
  assert.ok(record.includes('豚啵啵'))
  assert.ok(record.includes('成功'))
})

test('manifest 记录文件列表与警告', () => {
  const manifest = JSON.parse(buildManifestJson(data, ['images/01.png']))
  assert.equal(manifest.format, 'workbench-redraw-package')
  assert.equal(manifest.imageCount, 1)
  assert.deepEqual(manifest.files, ['images/01.png'])
  assert.equal(manifest.warnings.length, 1)
  assert.equal(manifest.character.label, '豚啵啵')
})
