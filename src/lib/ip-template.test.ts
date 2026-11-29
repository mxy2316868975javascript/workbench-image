import { describe, expect, it } from 'vitest'
import {
  GOOSE_COUPLE_TEMPLATE,
  buildTemplateIdentityBlock,
  buildTemplateScenePrompt,
  buildTemplateSheetPrompt,
  buildTemplateStyleBlock,
  getIpTemplate,
  isIpTemplateId,
  listIpTemplates,
  templateToIpFields,
} from './ip-template'
import { buildIpSheetPrompt, createIpFromTemplate, sanitizeIpCharacter } from './ip-library'
import { buildGroupSectionPrompt } from './group-generation'
import { buildNoTextShotPrompt } from './illustration/prompt'
import { buildIllustrationQaSystemPrompt } from './illustration/qa'

describe('白鹅情侣模板', () => {
  it('只注册一个可用模板，并能按 id 取回', () => {
    expect(listIpTemplates().map((item) => item.id)).toEqual(['goose-couple'])
    expect(getIpTemplate('goose-couple')).toBe(GOOSE_COUPLE_TEMPLATE)
    expect(isIpTemplateId('goose-couple')).toBe(true)
    expect(isIpTemplateId('unknown')).toBe(false)
  })

  it('身份锁包含两位角色和全部固定服装', () => {
    const text = buildTemplateIdentityBlock(GOOSE_COUPLE_TEMPLATE)
    expect(text).toContain('男鹅')
    expect(text).toContain('女鹅')
    expect(text).toContain('peacock-green shirt')
    expect(text).toContain('purple necktie')
    expect(text).toContain('pink bow')
    expect(text).toContain('Only these may change: 场景, 动作')
  })

  it('画风锁包含褐线、奶油底和配色比例', () => {
    const text = buildTemplateStyleBlock(GOOSE_COUPLE_TEMPLATE)
    expect(text).toContain('brown ink outlines')
    expect(text).toContain('#FBF8F0')
    expect(text).toContain('60%')
    expect(text).toContain('#3E8E7C')
    expect(text).toContain('#F2C3C6')
    expect(text).toContain('#C64600')
    expect(text).toContain('not pure black')
  })

  it('单张场景 Prompt 只放开场景与动作，默认不画文字', () => {
    const prompt = buildTemplateScenePrompt(GOOSE_COUPLE_TEMPLATE, '雨天的公交站', {
      action: '男鹅把伞往女鹅那边偏',
      symbol: '汗滴',
    })
    expect(prompt).toContain('Scene: 雨天的公交站')
    expect(prompt).toContain('Action: 男鹅把伞往女鹅那边偏')
    expect(prompt).toContain('Expression symbol: 汗滴')
    expect(prompt).toContain('Do not redesign the characters')
    expect(prompt).toContain('No text, lettering')
    expect(prompt).not.toContain('Only the explicitly requested Chinese text')
    expect(prompt).toContain('pure black')
  })

  it('设定表是双列三行、无文字、无场景道具', () => {
    const prompt = buildTemplateSheetPrompt(GOOSE_COUPLE_TEMPLATE)
    expect(prompt).toContain('2 columns × 3 rows')
    expect(prompt).toContain('Left column: 男鹅')
    expect(prompt).toContain('Right column: 女鹅')
    expect(prompt).toContain('Cream #FBF8F0')
    expect(prompt).toContain('no text')
  })

  it('字段投影是中文，并带上模板 id 与固定配色', () => {
    const fields = templateToIpFields(GOOSE_COUPLE_TEMPLATE)
    expect(fields.name).toBe('白鹅情侣')
    expect(fields.outfit).toContain('孔雀绿衬衫')
    expect(fields.outfit).toContain('粉蝴蝶结')
    expect(fields.colors).toContain('#FBF8F0')

    const character = createIpFromTemplate('goose-couple', 123)
    expect(character.templateId).toBe('goose-couple')
    expect(character.name).toBe('白鹅情侣')
    expect(character.status).toBe('draft')
    expect(character.createdAt).toBe(123)
  })

  it('模板 IP 的设定表 Prompt 直接走模板设定表', () => {
    expect(buildIpSheetPrompt(createIpFromTemplate('goose-couple'))).toBe(
      buildTemplateSheetPrompt(GOOSE_COUPLE_TEMPLATE),
    )
  })

  it('恢复 IP 库时保留合法模板 id，丢弃未知 id', () => {
    const kept = sanitizeIpCharacter({ name: '白鹅情侣', templateId: 'goose-couple' })
    expect(kept?.templateId).toBe('goose-couple')
    const dropped = sanitizeIpCharacter({ name: '白鹅情侣', templateId: 'not-a-template' })
    expect(dropped?.templateId).toBeUndefined()
  })
})

describe('模板接入 Prompt', () => {
  const ip = {
    name: '白鹅情侣',
    brief: '',
    appearance: '',
    outfit: '',
    colors: '',
    personality: '',
    templateId: 'goose-couple' as const,
  }

  it('插画无字版用模板画风替换小黑白底视觉 DNA', () => {
    const prompt = buildNoTextShotPrompt(
      {
        theme: '通勤',
        structure: '地图路线',
        coreIdea: '一个累但还在照顾对方',
        composition: '地铁门口，男鹅挡在女鹅前面',
        elements: ['地铁', '伞'],
        labels: ['累', '照顾'],
      },
      { mode: 'custom', ...ip },
    )
    expect(prompt).toContain('brown ink outlines')
    expect(prompt).toContain('#FBF8F0')
    expect(prompt).toContain('男鹅')
    expect(prompt).not.toContain('Pure white background')
    expect(prompt).not.toContain('小黑 anatomy')
  })

  it('组图 Prompt 注入模板身份与固定配色', () => {
    const prompt = buildGroupSectionPrompt({
      stylePrompt: '暖色绘本',
      seriesTitle: '白鹅日记',
      ip,
      section: { title: '第一段', text: '正文', imageHint: '雨天', imageText: '一起淋雨', imagePrompt: 'rainy bus stop' },
      index: 0,
      total: 2,
    })
    expect(prompt).toContain('Main character: 白鹅情侣')
    expect(prompt).toContain('purple necktie')
    expect(prompt).toContain('#3E8E7C')
    expect(prompt).toContain('keep the template character design and palette ratios')
  })

  it('模板 IP 的质检用模板清单，不再套小黑标准', () => {
    const prompt = buildIllustrationQaSystemPrompt('白鹅情侣', 'ip-template', 'goose-couple')
    expect(prompt).toContain('「白鹅情侣」系列插画质检员')
    expect(prompt).toContain('孔雀绿衬衫')
    expect(prompt).toContain('粉蝴蝶结')
    expect(prompt).not.toContain('小黑')
  })
})
