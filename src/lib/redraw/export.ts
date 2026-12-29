/** 全流程交付包里的文本产物：来源分析、文案清单、QA 报告、生成记录、参数与 manifest。 */

import { type LinkSource, platformLabel } from '../link/types.ts'
import type { PanelBriefItem } from './briefs.ts'
import type { ComposeQa, CoverQa } from './compose.ts'
import type { PublishPlan } from './publish.ts'
import {
  REDRAW_CANVAS,
  REDRAW_COVER,
  REDRAW_GAP,
  REDRAW_GENERATION,
  REDRAW_MARGINS,
  REDRAW_PANEL,
  REDRAW_PANEL_POSITIONS,
  REDRAW_TITLE,
  REDRAW_TITLE_SAFETY,
} from './template.ts'

export interface RedrawPackageCopyItem {
  index: number
  top: string
  bottom: string
}

export interface RedrawPackageImageItem {
  index: number
  qa: ComposeQa | null
  panelStatus: { top: string; bottom: string }
}

export interface RedrawPackageData {
  title: string
  exportedAt: string
  source: LinkSource | null
  /** 一句话起稿的用户输入；链接来源任务为空 */
  question?: string
  copy: RedrawPackageCopyItem[]
  briefs: PanelBriefItem[]
  prompts: RedrawPackageCopyItem[]
  images: RedrawPackageImageItem[]
  cover: { generated: boolean; qa: CoverQa | null }
  stale?: { panels: string[]; cover: boolean; publish: boolean } | null
  publish: PublishPlan | null
  character: { mode: string; label: string; description: string }
  stylePrompt: string
  credit: { originalAuthor: string; originalUrl: string; note: string }
  manualQa: { copy: boolean; character: boolean; leak: boolean; visual: boolean; publish: boolean }
  model: string
  endpoint: string
  warnings: string[]
}

const MODE_LABELS: Record<string, string> = {
  card: '角色卡',
  upload: '上传参考图',
  text: '文字描述生成',
}

export function characterModeLabel(mode: string): string {
  return MODE_LABELS[mode] ?? mode
}

export function redrawSlugify(title: string): string {
  const slug = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug.slice(0, 30) || '未命名'
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function imageFileName(index: number, ext = 'png'): string {
  return `${pad2(index + 1)}.${ext}`
}

export function panelFileStem(index: number, panel: 'top' | 'bottom'): string {
  return `${pad2(index + 1)}_${panel}`
}

export function redrawPackageFilename(title: string, count: number, date = new Date()): string {
  const stamp = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`
  return `复古图鉴版_${redrawSlugify(title)}_${count}图_${stamp}.zip`
}

function cell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n+/g, '<br>').replace(/\s+$/g, '') || '—'
}

export function buildLayoutSpecJson(): string {
  return JSON.stringify(
    {
      format: 'workbench-redraw-layout',
      version: 1,
      canvas: REDRAW_CANVAS,
      panel: REDRAW_PANEL,
      positions: REDRAW_PANEL_POSITIONS,
      gap: REDRAW_GAP,
      margins: REDRAW_MARGINS,
      title: {
        fontFamily: REDRAW_TITLE.fontFamily,
        fontWeight: REDRAW_TITLE.fontWeight,
        fontSize: REDRAW_TITLE.fontSize,
        color: REDRAW_TITLE.color,
        topOffset: REDRAW_TITLE.topOffset,
        lineHeight: REDRAW_TITLE.lineHeight,
        maxWidth: REDRAW_TITLE.maxWidth,
        glyphHeight: REDRAW_TITLE.glyphHeight,
        wrapPolicy: '固定字号换行，不缩字',
        verticalAlign: 'fixed-top-offset-overlay',
        overlayHalo: true,
      },
      titleSafety: { minTopGap: REDRAW_TITLE_SAFETY.minTopGap },
      generation: {
        model: 'gpt-image-2.6',
        size: REDRAW_GENERATION.size,
        layout: 'full-bleed-overlay',
        maxReferenceImages: REDRAW_GENERATION.maxReferenceImages,
        maxSourceImages: REDRAW_GENERATION.maxSourceImages,
      },
      cover: {
        panel: REDRAW_COVER.panel,
        title: REDRAW_COVER.title,
        generation: REDRAW_COVER.generation,
      },
    },
    null,
    2,
  )
}

export function buildSourceAnalysisMarkdown(data: RedrawPackageData): string {
  const source = data.source
  const lines: string[] = ['# 来源分析', '', '## 来源信息', '']
  if (source) {
    lines.push(`- 平台：${platformLabel(source.platform)}`)
    lines.push(`- 链接：${source.url}`)
    lines.push(`- 解析后地址：${source.resolvedUrl || '—'}`)
    lines.push(`- 内容 ID：${source.contentId || '—'}`)
    lines.push(`- 标题：${source.title || '—'}`)
    lines.push(`- 作者：${source.author || '—'}`)
    lines.push(`- 发布时间：${source.publishedAt || '—'}`)
    lines.push(
      `- 互动：赞 ${source.stats.likes ?? '—'} / 藏 ${source.stats.collects ?? '—'} / 评 ${source.stats.comments ?? '—'} / 转 ${source.stats.shares ?? '—'}`,
    )
    lines.push(`- 标签：${source.tags.length > 0 ? source.tags.join('、') : '—'}`)
    lines.push(`- 正文：${source.caption || '—'}`)
  } else if (data.question?.trim()) {
    lines.push('- 来源：一句话起稿')
    lines.push(`- 输入：${data.question.trim()}`)
  } else {
    lines.push('- 未解析到链接信息')
  }
  lines.push('')
  lines.push('## 原图与两格文案')
  lines.push('')
  lines.push('| 图号 | 上格 | 下格 |')
  lines.push('| --- | --- | --- |')
  for (const item of data.copy) {
    lines.push(`| ${pad2(item.index + 1)} | ${cell(item.top)} | ${cell(item.bottom)} |`)
  }
  lines.push('')
  lines.push('## 来源标注')
  lines.push('')
  lines.push(`- 原作者：${data.credit.originalAuthor || '—'}`)
  lines.push(`- 原链接：${data.credit.originalUrl || '—'}`)
  lines.push(`- 授权/备注：${data.credit.note || '—'}`)
  lines.push('')
  lines.push('## 说明')
  lines.push('')
  lines.push(
    '- 自动解析读取链接元数据与来源图 OCR 文案；v1 不自动执行跨账号同文检索和最早版本判定，来源结论由使用者在「来源标注」里填写。',
  )
  lines.push('- 发布或二创前，请确认原作者的授权与平台规则。')
  lines.push('')
  return lines.join('\n')
}

export function buildCopyMarkdown(data: RedrawPackageData): string {
  const briefByIndex = new Map(data.briefs.map((item) => [item.index, item]))
  const lines: string[] = [
    '# 文案清单',
    '',
    '| 图号 | 格 | 文案 | 画面简述 | 表情 / 动作 / 手势 |',
    '| --- | --- | --- | --- | --- |',
  ]
  for (const item of data.copy) {
    const brief = briefByIndex.get(item.index)
    for (const panel of ['top', 'bottom'] as const) {
      const copy = panel === 'top' ? item.top : item.bottom
      const briefItem = brief?.[panel]
      const performance = [
        briefItem?.expression ? `表情：${briefItem.expression}` : '',
        briefItem?.action ? `动作：${briefItem.action}` : '',
        briefItem?.gesture ? `手势：${briefItem.gesture}` : '',
      ]
        .filter(Boolean)
        .join('；')
      lines.push(
        `| ${pad2(item.index + 1)} | ${panel === 'top' ? '上格' : '下格'} | ${cell(copy)} | ${cell(briefItem?.description ?? '')} | ${cell(performance)} |`,
      )
    }
  }
  lines.push('')
  lines.push('## 固定版式')
  lines.push('')
  lines.push(`- 画布：${REDRAW_CANVAS.width}×${REDRAW_CANVAS.height}`)
  lines.push(`- 单格：${REDRAW_PANEL.width}×${REDRAW_PANEL.height}`)
  lines.push(`- 上格位置：x=${REDRAW_PANEL_POSITIONS.top.x}, y=${REDRAW_PANEL_POSITIONS.top.y}`)
  lines.push(`- 下格位置：x=${REDRAW_PANEL_POSITIONS.bottom.x}, y=${REDRAW_PANEL_POSITIONS.bottom.y}`)
  lines.push(`- 格间距：${REDRAW_GAP}px`)
  lines.push(`- 字体：${REDRAW_TITLE.fontFamily}`)
  lines.push(`- 字号：${REDRAW_TITLE.fontSize}px，固定不缩放`)
  lines.push(`- 标题颜色：${REDRAW_TITLE.color}`)
  lines.push(
    `- 标题布局：直接叠在满版插画顶部，顶端固定偏移、左右按墨迹居中（单行/多行统一固定基线），带浅色细描边/柔光`,
  )
  lines.push('')
  return lines.join('\n')
}

export function buildQaReportMarkdown(data: RedrawPackageData): string {
  const lines: string[] = ['# QA 报告', '', '## 人工检查', '']
  lines.push(`- [${data.manualQa.copy ? 'x' : ' '}] 文案与原文一致，未加字、未改写`)
  lines.push(`- [${data.manualQa.character ? 'x' : ' '}] 角色在各格中一致`)
  lines.push(`- [${data.manualQa.leak ? 'x' : ' '}] 画面中没有参考图文字、署名、品牌、水印或 logo`)
  lines.push(`- [${data.manualQa.visual ? 'x' : ' '}] 目视检查通过：羊皮纸、双线框、墨线淡彩、上下双格完整`)
  lines.push(`- [${data.manualQa.publish ? 'x' : ' '}] 标题、正文、话题标签已检查`)
  lines.push('')
  lines.push('## 自动检查')
  lines.push('')
  lines.push('| 图号 | 尺寸 | 边框 | 标题 | 问题 |')
  lines.push('| --- | --- | --- | --- | --- |')
  for (const item of data.images) {
    const qa = item.qa
    if (!qa) {
      lines.push(`| ${pad2(item.index + 1)} | 未合成 | 未检查 | 未检查 | 尚未合成 |`)
      continue
    }
    const sizeOk = qa.width === REDRAW_CANVAS.width && qa.height === REDRAW_CANVAS.height
    const titleOk = qa.titles.every((title) => title.ok)
    lines.push(
      `| ${pad2(item.index + 1)} | ${sizeOk ? `${qa.width}×${qa.height}` : `${qa.width}×${qa.height}（不符）`} | ${qa.border.ok ? '通过' : '异常'} | ${titleOk ? '通过' : '异常'} | ${cell(qa.issues.join('；'))} |`,
    )
  }
  lines.push('')
  lines.push('## 封面自动检查')
  lines.push('')
  if (data.cover.generated && data.cover.qa) {
    const qa = data.cover.qa
    const sizeOk = qa.width === REDRAW_CANVAS.width && qa.height === REDRAW_CANVAS.height
    lines.push('| 尺寸 | 边框 | 标题 | 问题 |')
    lines.push('| --- | --- | --- | --- |')
    lines.push(
      `| ${sizeOk ? `${qa.width}×${qa.height}` : `${qa.width}×${qa.height}（不符）`} | ${qa.border.ok ? '通过' : '异常'} | ${qa.title.ok ? '通过' : '异常'} | ${cell(qa.issues.join('；'))} |`,
    )
  } else {
    lines.push('- 封面未生成')
  }
  lines.push('')
  if (data.stale) {
    lines.push('## 生成快照与过期检查')
    lines.push('')
    lines.push(`- 过期图片：${data.stale.panels.length > 0 ? data.stale.panels.join('、') : '无'}`)
    lines.push(`- 封面过期：${data.stale.cover ? '是' : '否'}`)
    lines.push(`- 发布文案/封面方案可能过期：${data.stale.publish ? '是' : '否'}`)
    lines.push('')
  }
  if (data.warnings.length > 0) {
    lines.push('## 警告')
    lines.push('')
    for (const warning of data.warnings) lines.push(`- ${warning}`)
    lines.push('')
  }
  lines.push('## 判定标准')
  lines.push('')
  lines.push('- 边框：左右 x=30–33 / 1051–1054；上格 y=19–22 / 683–686；下格 y=719–722 / 1383–1386，允许 ±3px。')
  lines.push(
    `- 标题：吸管体 ${REDRAW_TITLE.fontSize}px（字重 ${REDRAW_TITLE.fontWeight}）直接叠在满版插画上，顶端固定距格顶 ${REDRAW_TITLE.topOffset}px、左右按墨迹居中；单行字高约 ${REDRAW_TITLE.glyphHeight}px、两行约 ${REDRAW_TITLE.glyphHeight + REDRAW_TITLE.lineHeight}px（允许 ±14px）；标题带浅色细描边/柔光，不绘制标题框或色块底带；插画铺满整个单格，轻微比例差时居中裁掉边缘少量背景，偏差过大时完整 contain 并告警。`,
  )
  lines.push(
    `- 封面：单格 (30,19) 1025×1367；边框 y=19–22 / 1382–1385；吸管体标题 ${REDRAW_COVER.title.fontSize}px，顶端距格顶 ${REDRAW_COVER.title.topOffset}px，直接叠在满版插画上。`,
  )
  lines.push(
    '- 标题安全区：标题直接叠加在插画上，不再预留独立标题带；按实际墨迹位置、字高与字体加载状态校验，插画未铺满单格或检测置信度不足会记为异常。',
  )
  lines.push('')
  return lines.join('\n')
}

export function buildGenerationRecordMarkdown(data: RedrawPackageData): string {
  const lines: string[] = ['# 生成记录', '']
  lines.push(`- 导出时间：${data.exportedAt}`)
  lines.push(`- 模型：${data.model}`)
  lines.push(`- 接口：${data.endpoint}`)
  lines.push(`- 形象来源：${characterModeLabel(data.character.mode)}`)
  lines.push(`- 形象名称：${data.character.label || '—'}`)
  lines.push(`- 形象描述：${data.character.description || '—'}`)
  lines.push(`- 单格尺寸：${REDRAW_GENERATION.size}`)
  lines.push(`- 参考图：角色参考图（最多 3 张）+ 风格参考图 1 张`)
  lines.push(
    `- 封面：${data.cover.generated ? `已生成（${REDRAW_COVER.panel.width}×${REDRAW_COVER.panel.height} 单格版式）` : '未生成'}`,
  )
  lines.push(`- 发布文案模型：${data.publish?.model || '—'}`)
  lines.push('')
  lines.push('## 风格提示词')
  lines.push('')
  lines.push('```text')
  lines.push(data.stylePrompt.trim())
  lines.push('```')
  lines.push('')
  lines.push('## 分格状态')
  lines.push('')
  lines.push('| 图号 | 上格 | 下格 |')
  lines.push('| --- | --- | --- |')
  for (const item of data.images) {
    lines.push(`| ${pad2(item.index + 1)} | ${item.panelStatus.top} | ${item.panelStatus.bottom} |`)
  }
  lines.push('')
  if (data.warnings.length > 0) {
    lines.push('## 警告')
    lines.push('')
    for (const warning of data.warnings) lines.push(`- ${warning}`)
    lines.push('')
  }
  lines.push('## 提示词文件')
  lines.push('')
  lines.push('- `prompts/style.txt`：风格提示词')
  lines.push('- `prompts/NN_top.txt`、`prompts/NN_bottom.txt`：每格最终提示词')
  lines.push('- `prompts/cover.txt`：封面最终提示词（如果已生成封面）')
  lines.push('- `publish/`：9 平台标题/正文/标签与封面方案')
  lines.push('- `specs/layout-spec.json`：固定版式参数')
  lines.push('')
  return lines.join('\n')
}

export function buildManifestJson(data: RedrawPackageData, files: string[]): string {
  return JSON.stringify(
    {
      format: 'workbench-redraw-package',
      version: 1,
      exportedAt: data.exportedAt,
      title: data.title,
      inputType: data.source ? 'link' : data.question?.trim() ? 'question' : 'unknown',
      ...(data.question?.trim() ? { question: data.question.trim() } : {}),
      source: data.source
        ? {
            platform: data.source.platform,
            url: data.source.url,
            contentId: data.source.contentId,
            author: data.source.author,
            title: data.source.title,
          }
        : null,
      stale: data.stale ?? null,
      character: {
        mode: data.character.mode,
        label: data.character.label,
      },
      style: '复古博物图鉴',
      model: data.model,
      imageCount: data.images.length + (data.cover.generated ? 1 : 0),
      cover: data.cover.generated,
      publish: data.publish
        ? {
            generatedAt: data.publish.generatedAt,
            model: data.publish.model,
            coverTitle: data.publish.cover.title,
            platforms: Object.fromEntries(
              Object.entries(data.publish.platforms)
                .filter(([, value]) => Boolean(value))
                .map(([id, value]) => [
                  id,
                  { primaryTitle: value?.primaryTitle ?? '', tagsCount: value?.tags.length ?? 0 },
                ]),
            ),
          }
        : null,
      files,
      warnings: data.warnings,
    },
    null,
    2,
  )
}
