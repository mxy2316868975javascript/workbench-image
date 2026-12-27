/** 角色替换纯逻辑：默认提示词、计划构建和请求尺寸，不依赖生图客户端。 */
import { xhsContentCardMax } from './publish-spec.ts'
import { DEFAULT_ROLE_REPLACE_CONFIG, type LinkImagePlan, type LinkSource, type RoleReplaceConfig } from './types.ts'

export const DEFAULT_ROLE_REPLACE_PROMPT = `你是一名图片编辑。请把第 1 张参考图（原帖底图）里的人物替换成第 2 张起参考图中的角色 IP，其余内容保持原样。

要求：
1. 只替换人物：把所有人类角色换成参考图中的 Q 版海豚角色；保留原图的版式、分镜、构图、背景、家具道具、文字内容和原有手绘/水彩/漫画画风。
2. 角色一致性：主角严格保持参考图造型（身体颜色、白色下颌/胸腹、大眼睛、腮红、背鳍、纸尿裤及印花、尾鳍、体型比例），不得改色、改体型、加配饰或简化。
3. 多人物区分：同一画面出现多个人物时，使用同一套海豚造型，仅通过身体颜色区分不同角色；不添加帽子、领结、围裙、眼镜等额外配饰。
4. 文字：原图里的中文文字逐字保留，不增删、不改写、不新增说明文字。
5. 禁止：水印、署名、账号、平台标识、截图黑边、UI 元素。`

export function effectiveRoleReplacePrompt(config: Pick<RoleReplaceConfig, 'prompt'>): string {
  return config.prompt.trim() || DEFAULT_ROLE_REPLACE_PROMPT
}

export function buildRoleReplacePrompt(input: {
  prompt: string
  characterName?: string
  referenceCount: number
}): string {
  const refs = Math.max(1, input.referenceCount)
  const character = input.characterName?.trim() ? `，角色：${input.characterName.trim()}` : ''
  return [
    `【参考图说明】第 1 张参考图 = 需要编辑的原帖图片；第 2 张起 = 角色参考图（共 ${refs} 张${character}）。`,
    '',
    input.prompt.trim(),
  ].join('\n')
}

/** 原帖每张图生成一个替换计划：第一张作封面，其余作内容页；按是否开启收尾图限制交付上限。 */
export function buildRoleReplacePlans(source: LinkSource, appendOutro = false): LinkImagePlan[] {
  const maxImages = 1 + xhsContentCardMax(appendOutro)
  return source.imageUrls.map((url, index) => ({
    index,
    role: index === 0 ? 'cover' : 'page',
    sourceIndex: index,
    sourceUrl: url,
    illustration: '',
    textLines: [],
    deliverySelected: index < maxImages,
    imageId: null,
    status: 'idle',
  }))
}

/** 按原图宽高比计算请求尺寸，长边不超过 1536，保持原图比例。 */
export function roleReplaceRequestSize(width: number, height: number): string {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return '1152x1536'
  const scale = 1536 / Math.max(width, height)
  const round16 = (value: number) => Math.max(256, Math.round(value / 16) * 16)
  return `${round16(width * scale)}x${round16(height * scale)}`
}

export function roleReplaceConfigOf(value: unknown): RoleReplaceConfig {
  if (!value || typeof value !== 'object') return { ...DEFAULT_ROLE_REPLACE_CONFIG }
  const record = value as Record<string, unknown>
  return {
    enabled: record.enabled === true,
    characterId: typeof record.characterId === 'string' ? record.characterId : null,
    referenceImageIds: Array.isArray(record.referenceImageIds)
      ? record.referenceImageIds.filter((item): item is string => typeof item === 'string').slice(0, 3)
      : [],
    prompt: typeof record.prompt === 'string' ? record.prompt.slice(0, 4_000) : '',
  }
}
