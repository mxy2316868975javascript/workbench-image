import {
  CheckCircle2,
  Compass,
  FileText,
  Image as ImageIcon,
  type LucideIcon,
  Play,
  RefreshCw,
  Settings2,
  Sparkles,
  UserRound,
} from 'lucide-react'
import type { WorkflowNodeType } from '@/lib/content/types'

/** 图文工作流节点类型图标，画布节点和检查器共用。 */
export const CONTENT_NODE_ICONS: Record<WorkflowNodeType, LucideIcon> = {
  start: Play,
  end: CheckCircle2,
  llm: Sparkles,
  image: ImageIcon,
  human: UserRound,
  tool: Settings2,
  condition: Compass,
  iteration: RefreshCw,
  code: FileText,
}
