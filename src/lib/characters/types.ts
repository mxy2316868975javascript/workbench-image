/**
 * 角色卡领域类型。
 * 卡片描述角色固有设定与出图画风；场景和镜头由生成流程负责。
 */

export interface CharacterColor {
  /** 稳定的行 id，只用于 UI 列表 */
  id: string
  /** 用途，例如 主体 / 阴影 / 点缀 */
  name: string
  /** #RRGGBB */
  hex: string
}

export type CharacterShotRole = 'cover' | 'reference'

/** 出图镜头：编辑角色卡时可以按它重新生成图片 */
export interface CharacterShot {
  id: string
  /** 用途，例如 封面 / 多视图设定、服装细节 */
  purpose: string
  /** 镜头指令，不含画风和角色卡 */
  prompt: string
  /** 生图尺寸，例如 1024x1536 */
  size: string
  role: CharacterShotRole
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
  notes: string
  tags: string[]
  /** 出图镜头，跟角色卡一起保存，编辑时可重新生成 */
  shots: CharacterShot[]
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
}

export interface CharacterImageRecord {
  id: string
  characterId: string
  kind: 'cover' | 'reference'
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
}

export const CARD_SCHEMA_VERSION = 3
export const NAME_MAX_LENGTH = 40
export const STYLE_MAX_LENGTH = 400
export const DEFAULT_SHOT_SIZE = '1024x1536'
export const MAX_PALETTE = 6
export const MAX_LOCKS = 8
export const MAX_TAGS = 12
export const MAX_REFERENCES = 5
export const MAX_SHOTS = MAX_REFERENCES + 1
