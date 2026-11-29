import { describe, expect, it } from 'vitest'
import {
  UPSTREAM_COLOR_USE,
  UPSTREAM_CONSTRAINTS,
  UPSTREAM_COPY_BLACKLIST,
  UPSTREAM_EDIT_REMOVE_TITLE,
  UPSTREAM_EDIT_STRENGTHEN_CHARACTER,
  UPSTREAM_IP,
  UPSTREAM_IP_PROFILE,
  UPSTREAM_PROMPT_TEMPLATE,
  UPSTREAM_QA_FAILURE_SIGNALS,
  UPSTREAM_QA_ITERATIONS,
  UPSTREAM_QA_MUST_PASS,
  UPSTREAM_STRUCTURES,
  UPSTREAM_VISUAL_DNA,
  renderUpstreamPromptTemplate,
} from './upstream-fixtures'
import {
  XIAOHEI_COLOR_USE,
  XIAOHEI_CONSTRAINTS,
  XIAOHEI_COPY_BLACKLIST,
  XIAOHEI_DEVIATIONS,
  XIAOHEI_EDIT_REMOVE_TITLE,
  XIAOHEI_EDIT_STRENGTHEN_CHARACTER,
  XIAOHEI_IP,
  XIAOHEI_IP_PROFILE,
  XIAOHEI_QA_FAILURE_SIGNALS,
  XIAOHEI_QA_ITERATIONS,
  XIAOHEI_QA_MUST_PASS,
  XIAOHEI_STRUCTURES,
  XIAOHEI_VISUAL_DNA,
} from './xiaohei'
import {
  buildEditPrompt,
  buildShotFilename,
  buildShotPrompt,
  findCopyRisk,
  shotWarnings,
  slugifyTitle,
  type ShotPromptFields,
} from './prompt'

const FIELDS: ShotPromptFields = {
  theme: '两个断点',
  structure: 'Workflow',
  coreIdea: '上下文从静态配置进化为动态加载',
  characterAction: '小黑在两段传送带之间搬 rules 文件',
  composition:
    '小黑站在两段断开的传送带之间，把散落的 rules 文件压成一块砖，再推上第二段传送带；橙色箭头标出从输入到输出的方向。',
  elements: ['传送带', 'rules 文件', '压缩砖'],
  labels: ['rules', '压砖', '上下文', '断点', '加载'],
}

describe('小黑 skill 保真', () => {
  it('生产常量与上游 fixture 逐字一致', () => {
    expect(XIAOHEI_VISUAL_DNA).toBe(UPSTREAM_VISUAL_DNA)
    expect(XIAOHEI_IP).toBe(UPSTREAM_IP)
    expect(XIAOHEI_COLOR_USE).toBe(UPSTREAM_COLOR_USE)
    expect(XIAOHEI_CONSTRAINTS).toBe(UPSTREAM_CONSTRAINTS)
    expect(XIAOHEI_EDIT_REMOVE_TITLE).toBe(UPSTREAM_EDIT_REMOVE_TITLE)
    expect(XIAOHEI_EDIT_STRENGTHEN_CHARACTER).toBe(UPSTREAM_EDIT_STRENGTHEN_CHARACTER)
  })

  it('8 种结构、IP 设定、反复刻清单与上游一致', () => {
    expect(XIAOHEI_STRUCTURES).toEqual(UPSTREAM_STRUCTURES)
    expect(XIAOHEI_IP_PROFILE).toEqual(UPSTREAM_IP_PROFILE)
    expect(XIAOHEI_COPY_BLACKLIST).toEqual(UPSTREAM_COPY_BLACKLIST)
  })

  it('QA 三组清单与上游一致', () => {
    expect(XIAOHEI_QA_MUST_PASS).toEqual(UPSTREAM_QA_MUST_PASS)
    expect(XIAOHEI_QA_FAILURE_SIGNALS).toEqual(UPSTREAM_QA_FAILURE_SIGNALS)
    expect(XIAOHEI_QA_ITERATIONS).toEqual(UPSTREAM_QA_ITERATIONS)
  })

  it('默认 Prompt 与上游模板输出逐字一致', () => {
    const expected = renderUpstreamPromptTemplate({
      theme: FIELDS.theme,
      structure: FIELDS.structure,
      coreIdea: FIELDS.coreIdea,
      composition: FIELDS.composition,
      elements: FIELDS.elements.join(' / '),
      labels: FIELDS.labels.join(' / '),
    })
    expect(buildShotPrompt(FIELDS)).toBe(expected)
    expect(buildShotPrompt(FIELDS)).toBe(
      UPSTREAM_PROMPT_TEMPLATE.replace('{正文配图主题}', FIELDS.theme)
        .replace(
          '{结构类型：Workflow / 系统局部 / 前后对比 / 角色状态 / 概念隐喻 / 方法分层 / 地图路线 / 小漫画分镜}',
          FIELDS.structure,
        )
        .replace('{这张图要表达的核心意思}', FIELDS.coreIdea)
        .replace(
          '{具体画面：小黑在哪里、正在做什么、主要物件是什么、信息如何流动}',
          FIELDS.composition,
        )
        .replace('{元素1} / {元素2} / {元素3} / {元素4}', FIELDS.elements.join(' / '))
        .replace(
          '{标注词1} / {标注词2} / {标注词3} / {标注词4} / {可选标注词5}',
          FIELDS.labels.join(' / '),
        ),
    )
  })

  it('默认 Prompt 不混入任何上游之外的字段', () => {
    const prompt = buildShotPrompt(FIELDS)
    expect(prompt).not.toContain('3:2')
    expect(prompt).not.toContain('Series title')
    expect(prompt).not.toContain('Main line')
    expect(prompt).not.toContain('Action pool')
    expect(prompt).not.toContain('action pool')
    expect(prompt).not.toContain('结构画法')
    expect(prompt).not.toContain('放在第')
    expect(prompt).not.toContain(FIELDS.characterAction)
  })

  it('自定义 IP 只替换 IP 段和颜色规则里的角色名', () => {
    const custom = buildShotPrompt(FIELDS, {
      mode: 'custom',
      name: '小蓝',
      brief: 'a small blue operator',
      appearance: 'round blue body, two white dot eyes',
      personality: 'deadpan',
    })
    const defaultPrompt = buildShotPrompt(FIELDS)
    const withoutCharacter = (value: string) =>
      value
        .split('\n')
        .filter((line) => !line.startsWith('小黑,') && !line.startsWith('小蓝.'))
        .map((line) => line.replace(/Black for main line art and .*?\./, 'Black for main line art and {IP}.'))
        .join('\n')
    expect(withoutCharacter(custom)).toBe(withoutCharacter(defaultPrompt))
    expect(custom).toContain('小蓝 must perform the core conceptual action')
    expect(custom).toContain('Black for main line art and 小蓝.')
    expect(defaultPrompt).toContain('Black for main line art and 小黑.')
  })

  it('必填字段为空时直接抛错，不静默补默认值', () => {
    expect(() => buildShotPrompt({ ...FIELDS, theme: '' })).toThrow('缺少配图主题')
    expect(() => buildShotPrompt({ ...FIELDS, coreIdea: '' })).toThrow('缺少核心意思')
    expect(() => buildShotPrompt({ ...FIELDS, composition: '' })).toThrow('缺少画面构图')
    expect(() => buildShotPrompt({ ...FIELDS, elements: [] })).toThrow('缺少建议元素')
    expect(() => buildShotPrompt({ ...FIELDS, labels: [] })).toThrow('缺少中文标注词')
    expect(() => buildShotPrompt({ ...FIELDS, structure: 'Workflow（流程图）' })).toThrow(
      '结构类型不在小黑 skill 的 8 种之内',
    )
  })

  it('编辑 Prompt 与上游一致，去标题必须给出原文', () => {
    expect(buildEditPrompt('strengthen-character')).toBe(UPSTREAM_EDIT_STRENGTHEN_CHARACTER)
    expect(buildEditPrompt('remove-title', '流程图')).toBe(
      UPSTREAM_EDIT_REMOVE_TITLE.replace('{要删除的文字}', '流程图'),
    )
    expect(() => buildEditPrompt('remove-title')).toThrow('去标题需要先填写左上角标题文字')
  })

  it('反复刻提醒、长度提醒与文件名只做 UI 辅助', () => {
    expect(findCopyRisk('小黑在传送带两个断点上卡住')).toBe('传送带两个断点')
    expect(findCopyRisk('小黑把纸团压成三种形状')).toBeUndefined()
    const warnings = shotWarnings({
      ...FIELDS,
      labels: ['一', '二', '三', '四', '五', '六', '七', '八', '九', '这是一个很长的标注'],
    })
    expect(warnings.some((item) => item.message.includes('超过 8 处'))).toBe(true)
    expect(warnings.some((item) => item.message.includes('超过 8 个字'))).toBe(true)
    expect(slugifyTitle('AI 工作流：两个断点')).toBe('AI-工作流两个断点')
    expect(buildShotFilename(0, '两个断点')).toBe('01-两个断点.png')
  })

  it('只登记了 4 个已确认偏差', () => {
    expect(XIAOHEI_DEVIATIONS.map((item) => item.id)).toEqual([
      'output-16x9-white-padding',
      'qa-automation',
      'custom-ip-advanced',
      'no-text-single-template',
    ])
  })
})
