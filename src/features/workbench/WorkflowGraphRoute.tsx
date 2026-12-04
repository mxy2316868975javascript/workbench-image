import { useParams } from 'react-router-dom'
import { WorkflowGraphPage } from './workflow/WorkflowGraphPage'

/** /posts/:id/workflow 路由壳：把路由参数传给只读工作流图。 */
export function WorkflowGraphRoute() {
  const { id } = useParams<{ id: string }>()
  return <WorkflowGraphPage postId={id} />
}
