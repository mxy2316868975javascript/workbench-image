/**
 * 第 5 步交付：按上游目录结构生成报告和文件清单。
 * 默认只导出 PNG；shot-list.md / qa.md 是可选附加，不改变默认交付。
 */
import type { IllustrationProject, IllustrationShot } from '../types'
import { paragraphAt, splitParagraphs } from './project'
import { qaIssueLabel } from './qa-label'
import { buildShotFilename, slugifyTitle } from './prompt'

export interface DeliveryCounts {
  total: number
  done: number
  pass: number
  warn: number
  fail: number
  unchecked: number
  approved: number
}

export function packageFolderName(project: Pick<IllustrationProject, 'title'>): string {
  return `${slugifyTitle(project.title || 'illustration')}-illustrations`
}

function sourceLine(project: IllustrationProject): string {
  const source = project.source
  if (!source?.title && !source?.url) return ''
  const label = source.kind === 'xhs' ? '小红书' : '反推'
  return [
    `来源：${label}`,
    source.title ? `《${source.title}》` : '',
    source.author ? ` @${source.author}` : '',
    source.url ? ` ${source.url}` : '',
  ].join('')
}

export function buildShotListMarkdown(project: IllustrationProject): string {
  const lines: string[] = [
    `# ${project.title || '正文配图方案'}`,
    '',
    '> 按 ian-xiaohei-illustrations 的 shot list 流程生成。默认 4-8 张，短文 1-3 张，长文不超过 9 张。',
    ...(sourceLine(project) ? ['', sourceLine(project)] : []),
    '',
    `文章段落数：${splitParagraphs(project.article).length}（afterParagraph：0 表示开头）`,
    '',
    '## Shot list',
    '',
  ]
  project.shots.forEach((shot, index) => {
    lines.push(
      `### ${String(index + 1).padStart(2, '0')} · ${shot.theme || '未命名'}`,
      '',
      `- 放在：${shot.afterParagraph === 0 ? '开头' : `第 ${shot.afterParagraph} 段后`}`,
      `- 核心意思：${shot.coreIdea || '（空）'}`,
      `- 结构类型：${shot.structure}`,
      `- ${project.ip.mode === 'custom' ? project.ip.name : '小黑'}在图里做什么：${shot.characterAction || '（空）'}`,
      `- 建议元素：${shot.elements.join(' / ') || '（空）'}`,
      `- 建议中文标注：${shot.labels.join(' / ') || '（空）'}`,
      `- 构图：${shot.composition || '（生成时发明）'}`,
      `- 质检：${shot.manualApproved ? '人工通过' : shot.qa ? shot.qa.verdict : '未质检'}`,
      '',
    )
    const paragraph = paragraphAt(project.article, shot.afterParagraph)
    if (paragraph) lines.push('对应段落原文：', '', `> ${paragraph.replace(/\n/g, '\n> ')}`, '')
  })
  return lines.join('\n')
}

export function buildQaMarkdown(project: IllustrationProject): string {
  const lines: string[] = [`# ${project.title || '正文配图'} · QA 报告`, '']
  project.shots.forEach((shot, index) => {
    lines.push(
      `## ${String(index + 1).padStart(2, '0')} · ${shot.theme || '未命名'}`,
      '',
      `- 结论：${shot.manualApproved ? '人工通过' : shot.qa?.verdict ?? '未质检'}`,
      `- 文件：${buildShotFilename(index, shot.theme || '未命名')}`,
    )
    if (shot.qa?.issues.length) {
      lines.push('', '问题：')
      for (const issue of shot.qa.issues) {
        lines.push(
          `- [${issue.severity}] ${qaIssueLabel(issue)}：${issue.message}${issue.evidence ? `（证据：${issue.evidence}）` : ''}`,
        )
      }
    }
    if (shot.qa?.fix && shot.qa.fix.type !== 'none') {
      lines.push('', `修复建议：${shot.qa.fix.type} · ${shot.qa.fix.instruction || '无说明'}`)
    }
    lines.push('')
  })
  return lines.join('\n')
}

export function buildPromptsJson(project: IllustrationProject): string {
  return JSON.stringify(
    {
      title: project.title,
      articleUpdatedAt: project.articleUpdatedAt,
      ip: {
        mode: project.ip.mode,
        name: project.ip.name,
        brief: project.ip.brief,
        appearance: project.ip.appearance,
        outfit: project.ip.outfit,
        colors: project.ip.colors,
        personality: project.ip.personality,
      },
      shots: project.shots.map((shot, index) => ({
        index: index + 1,
        file: buildShotFilename(index, shot.theme || '未命名'),
        afterParagraph: shot.afterParagraph,
        theme: shot.theme,
        coreIdea: shot.coreIdea,
        structure: shot.structure,
        characterAction: shot.characterAction,
        elements: shot.elements,
        labels: shot.labels,
        composition: shot.composition,
        prompt: shot.promptSnapshot,
        qa: shot.qa,
        manualApproved: shot.manualApproved ?? false,
      })),
    },
    null,
    2,
  )
}

export function deliveryCounts(
  project: IllustrationProject,
  doneShots: IllustrationShot[],
): DeliveryCounts {
  const doneIds = new Set(doneShots.map((shot) => shot.id))
  const counts: DeliveryCounts = {
    total: project.shots.length,
    done: doneShots.length,
    pass: 0,
    warn: 0,
    fail: 0,
    unchecked: 0,
    approved: 0,
  }
  for (const shot of project.shots) {
    if (!doneIds.has(shot.id)) continue
    if (shot.manualApproved) {
      counts.approved += 1
      continue
    }
    if (!shot.qa) {
      counts.unchecked += 1
      continue
    }
    if (shot.qa.verdict === 'pass') counts.pass += 1
    else if (shot.qa.verdict === 'warn') counts.warn += 1
    else counts.fail += 1
  }
  return counts
}

export function buildDeliveryReport(
  project: IllustrationProject,
  doneShots: IllustrationShot[],
): string {
  const counts = deliveryCounts(project, doneShots)
  const stable = project.shots.filter(
    (shot) => shot.manualApproved || shot.qa?.verdict === 'pass',
  )
  const optional = project.shots.filter(
    (shot) => !shot.manualApproved && (!shot.qa || shot.qa.verdict !== 'pass'),
  )
  return [
    ...(sourceLine(project) ? [sourceLine(project)] : []),
    `已生成 ${counts.done} / ${counts.total} 张。`,
    `通过 ${counts.pass} 张，警告 ${counts.warn} 张，失败 ${counts.fail} 张，未质检 ${counts.unchecked} 张，人工通过 ${counts.approved} 张。`,
    stable.length ? `最稳：${stable.map((shot) => shot.theme || '未命名').join('、')}` : '最稳：暂无',
    optional.length ? `可选/待修：${optional.map((shot) => shot.theme || '未命名').join('、')}` : '可选/待修：无',
    `保存路径：${packageFolderName(project)}/`,
  ].join('\n')
}
