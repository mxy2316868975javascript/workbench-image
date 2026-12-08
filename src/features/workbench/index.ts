import { installWorkbenchApi } from './workbenchApi'

// /posts 路由懒加载到这个 barrel 时才接上真实 API；
// 放在 main.tsx 会静态引入整个内容生产引擎，把首屏包拖大。
installWorkbenchApi()

export { PostsPage } from './PostsPage'
export { PostsRoute } from './PostsRoute'
export { WorkbenchPage } from './WorkbenchPage'
export { WorkflowGraphRoute } from './WorkflowGraphRoute'
