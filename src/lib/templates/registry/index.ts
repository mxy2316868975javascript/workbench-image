import type { AnyTemplate, BuiltinTemplate, CustomTemplate } from '../../types'
import { ECOM_FIELDS, ECOM_TEMPLATE } from '../ecom'
import { PPT_TEMPLATE, GORDEN_TEMPLATE } from '../slides'
import { EVC_TEMPLATE } from '../ecom-card'
import { DOC_ILLU_TEMPLATE, PAPER_COMIC_TEMPLATE, XIAOHEI_TEMPLATE, ZINE_TEMPLATE } from '../editorial'
import { VANE_TEMPLATE } from '../vane'
import { CC2_TEMPLATE } from '../cc2'

/** 内置模板的唯一展示顺序，兼容旧入口的注册顺序。 */
export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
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

/** 内置模板排在前面，自定义模板按传入顺序追加。 */
export function getAllTemplates(customs: CustomTemplate[]): AnyTemplate[] {
  return [...BUILTIN_TEMPLATES, ...customs]
}

export {
  ECOM_FIELDS,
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
}
