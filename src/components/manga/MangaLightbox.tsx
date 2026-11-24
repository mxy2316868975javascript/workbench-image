/** 分镜灯箱：全屏查看单格大图，左右切换相邻格，Esc 关闭 */
import { useStore } from '../../store/store'
import { mangaStore, useMangaStore } from '../../store/mangaStore'
import { ImageViewer } from '../viewer'
import type { ViewerItem } from '../viewer'

export function MangaLightbox() {
  const { lightbox, projects, activeProjectId } = useMangaStore()
  // 工作区互斥显示但保持挂载；非漫画工作区时不响应键盘
  const { workspace } = useStore()

  if (!lightbox) return null
  const project = activeProjectId ? projects[activeProjectId] : undefined
  if (!project) return null

  // 保持 sceneIds 与 index 一一对应，缺失的分镜显示为无图而不是错位
  const items: ViewerItem[] = lightbox.sceneIds.map((id, position) => {
    const scene = project.scenes.find((item) => item.id === id)
    const caption = [
      scene?.dialogue ? `对白「${scene.dialogue}」` : '',
      scene?.narration ? `旁白「${scene.narration}」` : '',
    ]
      .filter(Boolean)
      .join(' · ')
    return {
      id,
      src: scene?.imageBlob,
      title: `分镜 ${position + 1}`,
      caption: caption || undefined,
    }
  })

  return (
    <ImageViewer
      items={items}
      index={lightbox.index}
      onIndexChange={(next) => mangaStore.lightboxNav(next - lightbox.index)}
      onClose={() => mangaStore.closeLightbox()}
      active={workspace === 'manga'}
      title="分镜"
    />
  )
}
