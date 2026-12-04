import { useNavigate } from 'react-router-dom'
import { PostsPage } from './PostsPage'
import { useWorkbenchStore } from './useWorkbenchStore'

/** /posts 路由壳：创建后直接进入工作台，打开列表项也走同一跳转。 */
export function PostsRoute() {
  const navigate = useNavigate()
  return (
    <PostsPage
      onOpen={(postId) => navigate(`/posts/${postId}`)}
      onCreate={async (input) => {
        const post = await useWorkbenchStore.getState().createPost(input)
        navigate(`/posts/${post.id}`)
      }}
    />
  )
}
