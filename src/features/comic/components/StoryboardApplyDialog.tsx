import { Button, Modal } from '@/components/ui'
import type { ComicPageDraft, StoryboardPage } from '@/lib/comic'
import { storyboardApplyDiff } from '@/lib/comicScriptState'

interface StoryboardApplyDialogProps {
  open: boolean
  pages: ComicPageDraft[]
  storyboard: StoryboardPage[]
  onClose: () => void
  onConfirm: () => void
}

/** 应用分镜前核对画布改动；工作流确认和脚本页应用共用这一层。 */
export function StoryboardApplyDialog({ open, pages, storyboard, onClose, onConfirm }: StoryboardApplyDialogProps) {
  const diff = storyboardApplyDiff(storyboard, pages)
  const removedEdited = diff.removedPages.filter((page) => page.edited)

  return (
    <Modal
      open={open}
      title="核对画布改动"
      description="取消不会改动画布。保留的页按页 ID 匹配，已选图留在原格。"
      onClose={onClose}
      footer={
        <>
          <Button className="min-h-11" onClick={onClose}>
            取消
          </Button>
          <Button className="min-h-11" variant={removedEdited.length ? 'danger' : 'primary'} onClick={onConfirm}>
            确认应用
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-ink-2">
        <p>
          画布从 {pages.length} 页变为 {storyboard.length} 页：新增 {diff.addedPages} 页，移除{' '}
          {diff.removedPages.length} 页，{diff.movedPages} 页位置改变。
        </p>
        <p>
          已有页中，替换 {diff.replacedTitles} 个标题、{diff.replacedScenes} 段画面描述；补入 {diff.filledTitles}{' '}
          个标题、{diff.filledScenes} 段描述。保留 {diff.keptImages} 张已选图。
        </p>
        {removedEdited.length > 0 && (
          <div className="rounded-xl border border-danger/40 p-3 text-danger">
            <p className="font-semibold">以下已编辑页会被移除</p>
            <ul className="mt-1 list-inside list-disc">
              {removedEdited.map((page) => (
                <li key={page.number}>
                  原第 {page.number} 页（{page.images} 张已选图）
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  )
}
