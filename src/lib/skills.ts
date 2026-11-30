/**
 * 项目 skill 注册表：读取仓库根目录 skills/<id>/SKILL.md，
 * 正文作为 system prompt，references/ 下的 Markdown 按需加载。
 * 纯文本运行：不执行 scripts/，也不提供搜索、子代理或文件写入。
 */
import { parse as parseYaml } from 'yaml'

export type SkillInputType = 'text' | 'textarea' | 'number'

export interface SkillInput {
  key: string
  label: string
  type: SkillInputType
  required: boolean
  placeholder: string | null
  defaultValue: string
}

export interface SkillReference {
  /** Vite glob 的完整路径，例如 /skills/shendeng/references/gongshiku.md */
  path: string
  /** 相对 references/ 的展示名 */
  label: string
}

export interface Skill {
  id: string
  name: string
  displayName: string
  description: string
  license: string | null
  /** SKILL.md 正文，作为 system prompt */
  body: string
  inputs: SkillInput[]
  /** 可选 user message 模板，支持 {{变量}} */
  user: string | null
  model: string | null
  temperature: number | null
  maxTokens: number | null
  references: SkillReference[]
  source: string
}

export interface SkillIssue {
  source: string
  message: string
}

export interface SkillCatalog {
  skills: Skill[]
  issues: SkillIssue[]
}

export interface SkillMessage {
  role: 'system' | 'user'
  content: string
}

const SKILLS_ROOT = '/skills/'
const GENERIC_INPUT_KEY = 'input'
const INPUT_KEY_PATTERN = /^[\w.-]+$/
const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

const rawSkillModules = import.meta.glob('/skills/*/SKILL.md', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as unknown as Record<string, string>

const referenceModules = import.meta.glob('/skills/*/references/**/*.md', {
  query: '?raw',
  import: 'default',
}) as unknown as Record<string, () => Promise<string>>

const GENERIC_INPUT: SkillInput = {
  key: GENERIC_INPUT_KEY,
  label: '任务 / 输入',
  type: 'textarea',
  required: true,
  placeholder: '描述你要交给这个 skill 的任务',
  defaultValue: '',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readPositiveInt(value: unknown): number | null {
  const parsed = readNumber(value)
  return parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

function defaultValueOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

function normalizeInputs(raw: unknown, source: string, issues: SkillIssue[]): SkillInput[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) {
    issues.push({ source, message: 'inputs 必须是数组' })
    return []
  }

  const inputs: SkillInput[] = []
  const seen = new Set<string>()

  for (const [index, item] of raw.entries()) {
    if (!isRecord(item)) {
      issues.push({ source, message: `inputs[${index}] 必须是对象` })
      continue
    }

    const key = readString(item.key)?.trim() ?? ''
    if (!INPUT_KEY_PATTERN.test(key)) {
      issues.push({ source, message: `inputs[${index}] 的 key 无效，只能使用字母、数字、下划线、点和横线` })
      continue
    }
    if (seen.has(key)) {
      issues.push({ source, message: `inputs 里重复的 key：${key}` })
      continue
    }
    seen.add(key)

    const type = readString(item.type)
    const normalizedType: SkillInputType = type === 'textarea' || type === 'number' || type === 'text' ? type : 'text'

    inputs.push({
      key,
      label: readString(item.label)?.trim() || key,
      type: normalizedType,
      required: item.required === true,
      placeholder: readString(item.placeholder)?.trim() ?? null,
      defaultValue: defaultValueOf(item.default),
    })
  }

  return inputs
}

function referencesFor(skillId: string): SkillReference[] {
  const prefix = `${SKILLS_ROOT}${skillId}/references/`
  return Object.keys(referenceModules)
    .filter((path) => path.startsWith(prefix))
    .map((path) => ({ path, label: path.slice(prefix.length) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'zh-Hans-CN'))
}

function parseSkill(path: string, raw: string, issues: SkillIssue[]): Skill | null {
  const id = path.slice(SKILLS_ROOT.length, -'/SKILL.md'.length)
  const source = path.slice(1)
  const text = raw.replace(/^\uFEFF/, '')
  const match = FRONTMATTER_PATTERN.exec(text)

  if (!match) {
    issues.push({ source, message: '缺少 YAML frontmatter，文件需要以 --- 开头' })
    return null
  }

  let meta: unknown
  try {
    meta = parseYaml(match[1] ?? '')
  } catch (error) {
    issues.push({ source, message: `frontmatter 解析失败：${error instanceof Error ? error.message : String(error)}` })
    return null
  }

  if (!isRecord(meta)) {
    issues.push({ source, message: 'frontmatter 必须是对象' })
    return null
  }

  const body = text.slice(match[0].length).trim()
  if (!body) {
    issues.push({ source, message: 'SKILL.md 正文为空，不能作为 system prompt' })
    return null
  }

  const name = readString(meta.name)?.trim() || id
  const metadata = isRecord(meta.metadata) ? meta.metadata : null
  const displayName = (metadata ? readString(metadata.displayName)?.trim() : null) || name

  return {
    id,
    name,
    displayName,
    description: readString(meta.description)?.trim() ?? '',
    license: readString(meta.license)?.trim() ?? null,
    body,
    inputs: normalizeInputs(meta.inputs, source, issues),
    user: readString(meta.user)?.trim() ?? null,
    model: readString(meta.model)?.trim() ?? null,
    temperature: readNumber(meta.temperature),
    maxTokens: readPositiveInt(meta.maxTokens),
    references: referencesFor(id),
    source,
  }
}

function loadCatalog(): SkillCatalog {
  const issues: SkillIssue[] = []
  const skills: Skill[] = []

  for (const [path, raw] of Object.entries(rawSkillModules).sort(([a], [b]) => a.localeCompare(b))) {
    const skill = parseSkill(path, raw, issues)
    if (skill) skills.push(skill)
  }

  skills.sort((a, b) => a.displayName.localeCompare(b.displayName, 'zh-Hans-CN'))
  return { skills, issues }
}

export const skillCatalog: SkillCatalog = loadCatalog()

/** 有 inputs 用声明的；有 user 模板时不额外加表单；两者都没有时给一个通用任务输入。 */
export function effectiveInputs(skill: Skill): SkillInput[] {
  if (skill.user) return skill.inputs
  if (skill.inputs.length > 0) return skill.inputs
  return [GENERIC_INPUT]
}

export function initialSkillValues(skill: Skill): Record<string, string> {
  const values: Record<string, string> = {}
  for (const input of effectiveInputs(skill)) {
    values[input.key] = input.defaultValue
  }
  return values
}

export function missingRequiredInputs(skill: Skill, values: Record<string, string>): SkillInput[] {
  return effectiveInputs(skill).filter((input) => input.required && !(values[input.key] ?? '').trim())
}

export async function readSkillReference(path: string): Promise<string> {
  const load = referenceModules[path]
  if (!load) throw new Error(`找不到参考资料：${path}`)
  return load()
}

function renderTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, key: string) => values[key] ?? '')
}

export function buildSkillUserMessage(skill: Skill, values: Record<string, string>): string {
  if (skill.user) return renderTemplate(skill.user, values)
  if (skill.inputs.length > 0) {
    return skill.inputs.map((input) => `${input.label}：${(values[input.key] ?? '').trim()}`).join('\n')
  }
  return (values[GENERIC_INPUT_KEY] ?? '').trim()
}

/** 正文与选中的 references 拼成 system prompt；user 模板或通用输入作为 user message。 */
export async function buildSkillMessages(
  skill: Skill,
  values: Record<string, string>,
  referencePaths: string[] = [],
): Promise<SkillMessage[]> {
  const sections = [skill.body]

  for (const path of referencePaths) {
    const content = await readSkillReference(path)
    const label = path.split('/references/')[1] ?? path
    sections.push(`## 参考资料：${label}\n\n${content.trim()}`)
  }

  return [
    { role: 'system', content: sections.join('\n\n---\n\n') },
    { role: 'user', content: buildSkillUserMessage(skill, values) },
  ]
}
