import { describe, expect, it } from 'vitest'
import {
  CC2_TEMPLATE,
  DOC_ILLU_TEMPLATE,
  ECOM_TEMPLATE,
  EVC_TEMPLATE,
  GORDEN_TEMPLATE,
  PAPER_COMIC_TEMPLATE,
  PPT_TEMPLATE,
  VANE_TEMPLATE,
  XIAOHEI_TEMPLATE,
  ZINE_TEMPLATE,
  getAllTemplates,
  renderCustomTemplate,
} from './templates'
import type { CustomTemplate } from './types'

const BUILTIN_TEMPLATES = [
  ECOM_TEMPLATE,
  VANE_TEMPLATE,
  CC2_TEMPLATE,
  PPT_TEMPLATE,
  GORDEN_TEMPLATE,
  EVC_TEMPLATE,
  DOC_ILLU_TEMPLATE,
  PAPER_COMIC_TEMPLATE,
  XIAOHEI_TEMPLATE,
  ZINE_TEMPLATE,
]

describe('built-in templates', () => {
  it('keeps built-in IDs and registration order, then appends custom templates', () => {
    const custom: CustomTemplate = {
      id: 'custom-1',
      name: '自定义',
      description: '',
      fields: [],
      body: '{{topic}}',
      builtin: false,
      createdAt: 1,
    }

    expect(getAllTemplates([]).map((template) => template.id)).toEqual([
      'builtin-ecom-pdp',
      'builtin-vane',
      'builtin-cc2image',
      'builtin-ppt-page',
      'builtin-gorden-ppt',
      'builtin-ecom-card',
      'builtin-doc-illustrator',
      'builtin-paper-comic',
      'builtin-xiaohei',
      'builtin-zine-poster',
    ])
    expect(getAllTemplates([custom]).at(-1)).toBe(custom)
  })

  it('renders each built-in template with default values', () => {
    for (const template of BUILTIN_TEMPLATES) {
      const result = template.build({})
      expect(result.prompt, template.id).toBeTruthy()
      expect(result.prompt.length, template.id).toBeGreaterThan(20)
    }
  })

  it('includes EVC task-specific rules in its generated prompt', () => {
    const task = 'benefit'
    const fields = typeof EVC_TEMPLATE.fields === 'function' ? EVC_TEMPLATE.fields({ task }) : EVC_TEMPLATE.fields
    const values = Object.fromEntries(fields.map((field) => [field.key, '示例']))
    values.task = task
    const prompt = EVC_TEMPLATE.build(values).prompt

    expect(prompt).toContain('Feature → Advantage → Benefit → Evidence')
  })

  it('uses the selected Zine layout family in its prompt', () => {
    const layout = 'type-led（文字即主焦点，图像退后）'
    expect(ZINE_TEMPLATE.build({ layout }).prompt).toContain(`Layout family: ${layout}`)
  })

  it('replaces custom template placeholders and leaves missing values empty', () => {
    const template: CustomTemplate = {
      id: 'custom-1',
      name: '自定义',
      description: '',
      fields: [],
      body: '主题={{ topic }}；缺省={{missing}}',
      builtin: false,
      createdAt: 1,
    }
    expect(renderCustomTemplate(template, { topic: '春日' })).toBe('主题=春日；缺省=')
  })
})
