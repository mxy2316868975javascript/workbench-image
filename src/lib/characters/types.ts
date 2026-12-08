/**
 * 角色卡领域类型。
 * 卡片描述角色固有设定与出图画风；场景和镜头由生成流程负责。
 */

import type { GenerationOptions } from '../generation/types.ts'

export type CharacterColorRole = 'primary' | 'secondary' | 'accent'

export const CHARACTER_COLOR_ROLE_LABELS: Record<CharacterColorRole, string> = {
  primary: '主色',
  secondary: '辅色',
  accent: '点缀',
}

export interface CharacterColor {
  /** 稳定的行 id，只用于 UI 列表 */
  id: string
  /** 部位，例如 头发 / 皮肤 / 上衣 */
  name: string
  /** 主色 / 辅色 / 点缀 */
  role: CharacterColorRole
  /** #RRGGBB */
  hex: string
}

/** 性格、语气、身份与世界观、内容边界；只给文本模型，不进图片提示词。 */
export interface CharacterPersona {
  personality: string
  voice: string
  background: string
  boundaries: string[]
}

export type CharacterAssetKind = 'expression' | 'pose'

/** 表情或动作槽位；id 稳定，后续剧本可按 id 引用。 */
export interface CharacterAsset {
  id: string
  name: string
  /** 一句可执行描述：脸或身体怎么做 */
  description: string
  /** characterImages 里的图片 id；null 表示只有文字描述 */
  imageId: string | null
}

export type CharacterShotRole = 'cover' | 'reference'

/** full：prompt 原样发送；legacy：旧卡沿用画风 + 角色卡 + 固定要求的拼接。 */
export type CharacterShotPromptMode = 'full' | 'legacy'

/** 三视图槽位；普通镜头为 null。 */
export type CharacterShotView = 'front' | 'side' | 'back'

/** 出图镜头：编辑角色卡时可以按它重新生成图片 */
export interface CharacterShot {
  id: string
  /** 用途，例如 封面 / 多视图设定、服装细节 */
  purpose: string
  /** 完整提示词；legacy 模式下是旧镜头指令 */
  prompt: string
  /** 提示词模式；新镜头默认 full，旧卡缺字段时按 legacy 兼容 */
  promptMode: CharacterShotPromptMode
  /** 本镜头负向词；null 表示继承卡片级，空字符串表示明确不使用负向词 */
  negativePrompt: string | null
  /** 生图尺寸，例如 1024x1536；头像可直接写 1024x1024 */
  size: string
  /** 本镜头 seed；null 表示继承卡片级 */
  seed: number | null
  role: CharacterShotRole
  /** 本镜头使用的参考图 id；空表示纯文本生成 */
  referenceIds: string[]
  /** 单次候选数量；Phase 3 使用，当前默认 1 */
  candidateCount: 1 | 2 | 4
  /** 三视图槽位；普通镜头为 null */
  view: CharacterShotView | null
}

export interface CharacterDraft {
  name: string
  species: string
  proportion: string
  face: string
  palette: CharacterColor[]
  outfit: string
  markers: string
  lineStyle: string
  /** 出图画风，只用于拼生图提示词，不进入角色卡正文 */
  style: string
  /** 禁改项：改了就不像的设定 */
  locks: string[]
  /** 可变项：表情、姿势、手里道具 */
  flexible: string
  /** 表演规则：身体语言、表情、手部、道具互动；只进出图提示词 */
  acting: string
  notes: string
  tags: string[]
  /** 人格与内容边界，用于剧本、文案等文本生成 */
  persona: CharacterPersona
  /** 表情槽位：稳定 id + 一句描述 + 可选参考图 */
  expressions: CharacterAsset[]
  /** 动作槽位：稳定 id + 一句描述 + 可选参考图 */
  poses: CharacterAsset[]
  /** 出图镜头，跟角色卡一起保存，编辑时可重新生成 */
  shots: CharacterShot[]
  /** 出图参数：负向词、固定 seed、一致性评分与自动重试 */
  generation: GenerationOptions
  /** 是否已经补过三视图槽位；用户删掉后不再自动复活 */
  threeViewsInitialized: boolean
}

export interface CharacterCard extends CharacterDraft {
  id: string
  /** 小写名称，列表搜索用 */
  nameLower: string
  coverImageId: string | null
  referenceImageIds: string[]
  favorite: boolean
  /** IndexedDB 索引不处理 null，用 0/1 */
  archived: 0 | 1
  /** 内容版本，每次写入 +1 */
  revision: number
  /** 结构版本，字段变更时提升 */
  schemaVersion: number
  createdAt: number
  updatedAt: number
}

/** 已经压缩好、等待落库的图片 */
export interface PreparedImage {
  id: string
  blob: Blob
  mime: string
  width: number
  height: number
  /** 参考图来源镜头；只有保存为参考图时使用 */
  shotId?: string | null
  /** 参考图展示标签；只有保存为参考图时使用 */
  label?: string | null
}

/** 表情/动作槽位上传的图片；保存时写入 characterImages 并挂到 assetId。 */
export interface PreparedAssetImage extends PreparedImage {
  kind: CharacterAssetKind
  /** 槽位 id，对应 expressions/poses 里的 CharacterAsset.id */
  assetId: string
}

export interface CharacterImageRecord {
  id: string
  characterId: string
  kind: 'cover' | 'reference' | 'generated' | CharacterAssetKind
  /** 来源镜头；重新生成同一镜头时用于替换旧图 */
  shotId?: string | null
  /** 表情/动作槽位 id */
  assetId?: string | null
  label?: string | null
  /** 本次编辑会话；放弃编辑时只清理这一批生成图 */
  sessionId?: string | null
  blob: Blob
  mime: string
  width: number
  height: number
  createdAt: number
}

export interface SaveCharacterInput {
  /** null 表示新建 */
  id: string | null
  draft: CharacterDraft
  /** 新封面；null 表示沿用或按 removeCover 处理 */
  cover: PreparedImage | null
  removeCover: boolean
  addReferences: PreparedImage[]
  removeReferenceIds: string[]
  /** 表情/动作槽位新增的上传图 */
  addAssets?: PreparedAssetImage[]
  /** 要删除的表情/动作上传图；被其他字段复用的图会被 repo 跳过 */
  removeAssetImageIds?: string[]
}

export const CARD_SCHEMA_VERSION = 8
export const NAME_MAX_LENGTH = 40
export const STYLE_MAX_LENGTH = 400
export const ACTING_MAX_LENGTH = 600
export const DEFAULT_SHOT_SIZE = '1024x1536'
export const SHOT_PROMPT_MAX_LENGTH = 4000
export const SHOT_NEGATIVE_MAX_LENGTH = 600
export const MAX_PALETTE = 6
export const MAX_LOCKS = 8
export const MAX_TAGS = 12
export const MAX_REFERENCES = 8
export const MAX_SHOTS = 12
export const PERSONA_TEXT_MAX = 300
export const PERSONA_BACKGROUND_MAX = 600
export const MAX_BOUNDARIES = 6
export const BOUNDARY_MAX = 60
export const MAX_EXPRESSIONS = 10
export const MAX_POSES = 8
export const ASSET_NAME_MAX = 20
export const ASSET_DESC_MAX = 120
