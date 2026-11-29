/** 配图灯箱：按 shot 顺序聚合已完成图片，左右切换与主灯箱一致。 */
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { store, useStore } from '../../store/store'
import { ImageViewer, type ViewerItem } from '../viewer'

export function IllustrationLightbox() {
  const { lightbox, projects, activeProjectId } = useIllustrationStore()
  const { workspace, tasks } = useStore()
  if (!lightbox) return null
  const project = activeProjectId ? projects[activeProjectId] : undefined
  if (!project) return null

  const items: ViewerItem[] = lightbox.shotIds.map((shotId, position) => {
    const shot = project.shots.find((item) => item.id === shotId)
    const task = shot?.taskId ? tasks[shot.taskId] : undefined
    const imageId = task?.imageIds[0]
    return {
      id: shotId,
      title: `配图 ${position + 1} · ${shot?.theme || '未命名'}`,
      caption: shot?.coreIdea,
      resolveSrc: imageId
        ? async () => (await store.getFullImage(imageId))?.blob
        : undefined,
    }
  })

  return (
    <ImageViewer
      items={items}
      index={lightbox.index}
      onIndexChange={(next) => illustrationStore.lightboxNav(next - lightbox.index)}
      onClose={() => illustrationStore.closeLightbox()}
      active={workspace === 'manga'}
      title="正文配图"
      zoom
    />
  )
}
