import type { XYPosition } from '@xyflow/react'
import {
  FileText,
  Flag,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  type LucideIcon,
  Save,
  UserRound,
} from 'lucide-react'
import { LAB_NODE_IDS, type LabNodeId } from './model'

export interface LabNodeDefinition {
  id: LabNodeId
  index: number
  title: string
  hint: string
  icon: LucideIcon
  position: XYPosition
  handles: {
    target: 'top' | 'left' | 'right' | null
    source: 'bottom' | 'right' | 'left' | null
  }
}

/**
 * 固定 4 行阶梯布局：图包围盒接近画布比例，避免竖排把字号压小。
 * 列距 352（节点宽 280 + 72 间隙），行距 216（静态高约 104，运行态撑高后仍留约 64）。
 * 节点可拖动，坐标会覆盖这里的默认值。
 */
export const LAB_NODE_DEFINITIONS: Record<LabNodeId, LabNodeDefinition> = {
  source: {
    id: 'source',
    index: 1,
    title: '来源',
    hint: '小红书链接或手动文案',
    icon: Link2,
    position: { x: 0, y: 0 },
    handles: { target: null, source: 'bottom' },
  },
  vision: {
    id: 'vision',
    index: 2,
    title: '图文解析',
    hint: '逐图 OCR 与画面描述',
    icon: ImageIcon,
    position: { x: 0, y: 216 },
    handles: { target: 'top', source: 'right' },
  },
  content: {
    id: 'content',
    index: 3,
    title: '内容整理',
    hint: '断句、分类与质量检查',
    icon: FileText,
    position: { x: 352, y: 216 },
    handles: { target: 'left', source: 'bottom' },
  },
  character: {
    id: 'character',
    index: 4,
    title: '角色确认',
    hint: '角色卡或 AI 候选',
    icon: UserRound,
    position: { x: 352, y: 432 },
    handles: { target: 'top', source: 'right' },
  },
  storyboard: {
    id: 'storyboard',
    index: 5,
    title: '分镜生成',
    hint: '页数、格子与画面描述',
    icon: LayoutTemplate,
    position: { x: 704, y: 432 },
    handles: { target: 'left', source: 'bottom' },
  },
  save: {
    id: 'save',
    index: 6,
    title: '保存项目',
    hint: '创建项目并写入本机',
    icon: Save,
    position: { x: 704, y: 648 },
    handles: { target: 'top', source: 'left' },
  },
  done: {
    id: 'done',
    index: 7,
    title: '完成',
    hint: '进入分镜生图台',
    icon: Flag,
    position: { x: 352, y: 648 },
    handles: { target: 'right', source: null },
  },
}

export const LAB_NODE_LIST = LAB_NODE_IDS.map((id) => LAB_NODE_DEFINITIONS[id])

export interface LabEdgeDefinition {
  id: string
  source: LabNodeId
  target: LabNodeId
  sourceHandle: string
  targetHandle: string
}

export const LAB_EDGES: LabEdgeDefinition[] = [
  { id: 'e-source-vision', source: 'source', target: 'vision', sourceHandle: 'bottom', targetHandle: 'top' },
  { id: 'e-vision-content', source: 'vision', target: 'content', sourceHandle: 'right', targetHandle: 'left' },
  { id: 'e-content-character', source: 'content', target: 'character', sourceHandle: 'bottom', targetHandle: 'top' },
  {
    id: 'e-character-storyboard',
    source: 'character',
    target: 'storyboard',
    sourceHandle: 'right',
    targetHandle: 'left',
  },
  { id: 'e-storyboard-save', source: 'storyboard', target: 'save', sourceHandle: 'bottom', targetHandle: 'top' },
  { id: 'e-save-done', source: 'save', target: 'done', sourceHandle: 'left', targetHandle: 'right' },
]

export function isLabNodeId(value: string): value is LabNodeId {
  return (LAB_NODE_IDS as readonly string[]).includes(value)
}
