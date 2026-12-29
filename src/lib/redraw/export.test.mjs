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
  briefs: [
    {
      index: 0,
      top: {
        description: '海豚站在古籍与指南针之间',
        expression: '笃定',
        action: '摊开书页',
        gesture: '单指指向上方标题',
      },
      bottom: { description: '海豚在木桌前翻文件', expression: '委屈', action: '翻找文件', gesture: '托腮' },
    },
  ],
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
  cover: { generated: false, qa: null },
  publish: null,
  character: { mode: 'card', label: '豚啵啵', description: '蓝色小海豚' },
  stylePrompt: '复古博物图鉴',
  credit: { originalAuthor: '原作者', originalUrl: 'https://example.com/origin', note: '仅学习' },
  manualQa: { copy: true, character: true, leak: true, visual: false, publish: true },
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
  assert.ok(spec.title.fontFamily.includes('"Workbench Xiguan"'))
  assert.equal(spec.title.fontWeight, 500)
  assert.equal(spec.title.fontSize, 56)
  assert.equal(spec.cover.title.fontFamily.includes('"Workbench Xiguan"'), true)
  assert.equal(spec.title.verticalAlign, 'fixed-top-offset-overlay')
  assert.equal(spec.titleSafety.minTopGap, 12)
  assert.equal('minBottomGap' in spec.titleSafety, false)
  assert.equal(spec.generation.layout, 'full-bleed-overlay')
  assert.equal('topBlankRatioSingleLine' in spec.generation, false)
  assert.equal(spec.cover.title.fontSize, 78)
  assert.equal('subtitle' in spec.cover, false)
})

test('文案清单与来源分析包含关键字段', () => {
  const copy = buildCopyMarkdown(data)
  assert.ok(copy.includes('心理学上有一个真相'))
  assert.ok(copy.includes('只要你把该做的事情做了'))
  assert.ok(copy.includes('表情：笃定'))
  assert.ok(copy.includes('动作：翻找文件'))
  assert.ok(copy.includes('手势：托腮'))
  const source = buildSourceAnalysisMarkdown(data)
  assert.ok(source.includes('小红书'))
  assert.ok(source.includes('演示作者'))
  assert.ok(source.includes('原作者'))
  assert.ok(!source.includes('## 输入文案'))
})

test('QA 报告与生成记录写出人工与自动检查', () => {
  const qa = buildQaReportMarkdown(data)
  assert.ok(qa.includes('[x] 文案与原文一致'))
  assert.ok(qa.includes('[ ] 目视检查通过'))
  assert.ok(qa.includes('[x] 标题、正文、话题标签已检查'))
  assert.ok(qa.includes('封面未生成'))
  assert.ok(qa.includes('| 01 | 1080×1408 | 通过 |'))
  const record = buildGenerationRecordMarkdown(data)
  assert.ok(record.includes('gpt-image-2.6'))
  assert.ok(record.includes('豚啵啵'))
  assert.ok(record.includes('成功'))
})

test('manifest 记录文件列表与警告', () => {
  const manifest = JSON.parse(buildManifestJson(data, ['images/01.png']))
  assert.equal(manifest.format, 'workbench-redraw-package')
  assert.equal(manifest.inputType, 'link')
  assert.equal('textSource' in manifest, false)
  assert.equal(manifest.imageCount, 1)
  assert.equal(manifest.cover, false)
  assert.equal(manifest.publish, null)

  const withCover = JSON.parse(
    buildManifestJson(
      {
        ...data,
        cover: {
          generated: true,
          qa: {
            width: 1080,
            height: 1408,
            border: { ok: true, rows: [], cols: [], issues: [] },
            title: { ok: true, lines: 1, height: 74, topOffset: 60, expectedTopOffset: 60, issues: [] },
            issues: [],
          },
        },
        publish: {
          platforms: {
            xhs: {
              primaryTitle: '心理学上有一个真相',
              tags: ['#心理学', '#内耗'],
              body: '正文',
              titles: [],
              language: 'zh',
              platform: 'xhs',
            },
          },
          cover: {
            title: '心理学上有一个真相',
            expression: '笃定',
            action: '摊开书页',
            gesture: '指向上方',
            props: ['古籍'],
            composition: '居中',
            ctrReason: '反差',
          },
          activePlatform: 'xhs',
          generatedAt: '2026-12-27T00:00:00.000Z',
          model: 'gpt-5.4',
          warnings: [],
        },
      },
      ['images/00-cover.png', 'images/01.png'],
    ),
  )
  assert.equal(withCover.imageCount, 2)
  assert.equal(withCover.cover, true)
  assert.equal(withCover.publish.coverTitle, '心理学上有一个真相')
  assert.equal(withCover.publish.platforms.xhs.tagsCount, 2)
  assert.deepEqual(manifest.files, ['images/01.png'])
  assert.equal(manifest.warnings.length, 1)
  assert.equal(manifest.character.label, '豚啵啵')
})

test('未解析来源的任务；stale 摘要仍写入 QA 与 manifest', () => {
  const noSourceData = {
    ...data,
    source: null,
    title: '未命名',
    stale: { panels: [], cover: false, publish: true },
  }
  const source = buildSourceAnalysisMarkdown(noSourceData)
  assert.ok(source.includes('- 未解析到链接信息'))
  assert.ok(!source.includes('## 输入文案'))
  const qa = buildQaReportMarkdown(noSourceData)
  assert.ok(qa.includes('## 生成快照与过期检查'))
  assert.ok(qa.includes('- 发布文案/封面方案可能过期：是'))
  const manifest = JSON.parse(buildManifestJson(noSourceData, ['images/01.png']))
  assert.equal(manifest.inputType, 'unknown')
  assert.equal(manifest.source, null)
  assert.equal('textSource' in manifest, false)
  assert.deepEqual(manifest.stale, { panels: [], cover: false, publish: true })
})

test('一句话起稿任务：来源分析写入输入，manifest 标记 question', () => {
  const questionData = {
    ...data,
    source: null,
    title: '为什么越睡越累？',
    question: '为什么越睡越累？',
  }
  const source = buildSourceAnalysisMarkdown(questionData)
  assert.ok(source.includes('- 来源：一句话起稿'))
  assert.ok(source.includes('- 输入：为什么越睡越累？'))
  assert.ok(!source.includes('- 未解析到链接信息'))
  const manifest = JSON.parse(buildManifestJson(questionData, ['images/01.png']))
  assert.equal(manifest.inputType, 'question')
  assert.equal(manifest.question, '为什么越睡越累？')
  assert.equal(manifest.source, null)
})

test('QA 报告写入标题与插画间距异常并兼容旧 QA 夹具', () => {
  const report = buildQaReportMarkdown({
    ...data,
    images: [
      {
        index: 0,
        panelStatus: { top: '成功', bottom: '成功' },
        qa: {
          ...data.images[0].qa,
          titles: [
            {
              position: 'top',
              lineCount: 1,
              expectedTop: 58,
              expectedHeight: 50,
              band: null,
              ok: true,
              issues: [],
            },
            {
              position: 'bottom',
              lineCount: 1,
              expectedTop: 758,
              expectedHeight: 50,
              band: null,
              ok: false,
              issues: ['下格标题距插画过近：标题底线 y=815，插画起点 y=813，间距 -2px，至少需要 12px'],
            },
          ],
          issues: ['下格标题距插画过近：标题底线 y=815，插画起点 y=813，间距 -2px，至少需要 12px'],
        },
      },
    ],
  })
  assert.ok(report.includes('| 01 | 1080×1408 | 通过 | 异常 | 下格标题距插画过近'))
  assert.ok(report.includes('标题安全区：标题直接叠加在插画上，不再预留独立标题带'))
  assert.equal(buildQaReportMarkdown(data).includes('标题安全区'), true)
})
