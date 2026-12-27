import { NAME_MAX_LENGTH } from '../characters/types.ts'

/** 给导入角色生成唯一名称：先按后缀长度截断基础名，避免 40 字原名截断后永远撞名。 */
export function uniqueImportName(base: string, names: Set<string>): string {
  let name = base
  let suffix = 2
  while (names.has(name)) {
    const suffixText = ` 副本 ${suffix}`
    const baseText = base.slice(0, Math.max(0, NAME_MAX_LENGTH - suffixText.length))
    name = `${baseText}${suffixText}`.slice(0, NAME_MAX_LENGTH)
    suffix += 1
  }
  return name
}
