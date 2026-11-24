/**
 * 提示词模板兼容入口。
 * 模板实现按领域拆分到 templates/，这里保留历史命名导出与自定义模板 API。
 */
import type { AnyTemplate, CustomTemplate } from './types'
import {
  CC2_TEMPLATE,
  ECOM_FIELDS,
  DOC_ILLU_TEMPLATE,
  ECOM_TEMPLATE,
  EVC_TEMPLATE,
  GORDEN_TEMPLATE,
  PAPER_COMIC_TEMPLATE,
  PPT_TEMPLATE,
  VANE_TEMPLATE,
  XIAOHEI_TEMPLATE,
  ZINE_TEMPLATE,
  getAllTemplates as getRegisteredTemplates,
} from './templates/registry'

export {
  ECOM_FIELDS,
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
}

/** 自定义模板按字段占位符替换，缺失值继续替换为空字符串。 */
export function renderCustomTemplate(t: CustomTemplate, values: Record<string, string>): string {
  return t.body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? '')
}

export function getAllTemplates(customs: CustomTemplate[]): AnyTemplate[] {
  return getRegisteredTemplates(customs)
}
