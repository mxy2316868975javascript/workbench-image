import { Check, RefreshCw, UserRound } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import { getSelectedCandidate, getSelectedCard, useLabFlowStore } from '../useLabFlowStore'
import { CandidateCard } from './CandidateCard'
import { CharacterCover } from './CharacterPicker'

export function CharacterInspector() {
  const state = useLabFlowStore()
  const content = state.content
  const selectedCard = getSelectedCard(state)
  const selectedCandidate = getSelectedCandidate(state)
  const selectedName = selectedCard?.name ?? selectedCandidate?.name ?? null
  const characterStatus = state.flow.nodes.character.status
  const needsConfirm = Boolean(selectedName) && characterStatus !== 'success' && characterStatus !== 'skipped'
  const canSkip = !selectedName && characterStatus === 'ready'
  const busy = Boolean(state.running)

  if (!content) {
    return (
      <p className="rounded-xl border border-dashed border-line p-4 text-center text-[11px] leading-5 text-ink-3">
        内容整理完成后，可以从角色卡库选一个角色，或直接使用解析出的角色候选。没有角色也能继续生成。
      </p>
    )
  }

  const selectedCandidateImage = selectedCandidate
    ? (content.images.find((image) => image.id === selectedCandidate.referenceImageIds[0]) ?? null)
    : null

  return (
    <fieldset disabled={busy} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={state.openPicker}>
          {selectedCard ? '换角色卡' : selectedCandidate ? '换角色' : '选择角色'}
        </Button>
        {selectedCard || selectedCandidate ? (
          <Button size="sm" variant="ghost" onClick={() => state.selectCard(null)}>
            让 AI 决定（跳过）
          </Button>
        ) : null}
      </div>

      {needsConfirm ? (
        <div className="rounded-xl border border-accent/45 bg-accent-soft/35 p-3">
          <p className="text-[11px] leading-4 text-ink-2">
            已自动选中「{selectedName}」。确认后会在全篇使用这个角色；直接点「生成分镜」也会沿用当前选择。
          </p>
          <Button
            className="mt-2"
            size="sm"
            variant="primary"
            onClick={state.confirmCharacter}
            leftIcon={<Check className="h-3.5 w-3.5" />}
          >
            确认使用「{selectedName}」
          </Button>
        </div>
      ) : null}

      {state.characterDirty && state.storyboard ? (
        <div className="rounded-xl border border-warn/40 bg-warn-soft p-3">
          <p className="text-[11px] leading-4 text-warn">
            角色已更改，现有分镜仍使用旧角色。重新生成后会把
            {selectedName ? `「${selectedName}」` : '让 AI 重新设计的角色'}应用到全篇，并创建新项目。
          </p>
          <Button
            className="mt-2"
            size="sm"
            variant="secondary"
            onClick={() => void state.generate()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            重新生成并应用到全篇
          </Button>
        </div>
      ) : null}

      {canSkip ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-subtle/50 p-3">
          <p className="text-[11px] leading-4 text-ink-2">没有指定角色时，分镜模型会按内容设计一个全篇角色。</p>
          <Button size="sm" variant="secondary" onClick={() => state.selectCard(null)}>
            跳过角色
          </Button>
        </div>
      ) : null}

      {selectedCard ? (
        <div className="flex items-center gap-3 rounded-xl border border-accent/40 bg-accent-soft/40 p-3">
          <span className="h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-panel">
            <CharacterCover imageId={selectedCard.coverImageId} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-semibold text-ink">{selectedCard.name}</p>
              <Badge tone="accent">全篇</Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-ink-3">生成分镜时应用到所有页和格子；封面优先作为参考图</p>
          </div>
        </div>
      ) : null}

      {selectedCandidate && !needsConfirm ? (
        <p className="text-[11px] leading-4 text-ink-2">
          全篇使用 AI 角色「{selectedCandidate.name}」；生成分镜时应用到所有页和格子。
        </p>
      ) : null}

      {content.characters.length > 0 ? (
        <div className="grid gap-2">
          {content.characters.map((candidate) => (
            <CandidateCard
              key={candidate.id}
              candidate={candidate}
              image={content.images.find((image) => image.id === candidate.referenceImageIds[0]) ?? null}
              selected={selectedCandidate?.id === candidate.id}
              onSelect={() => state.selectCandidate(candidate.id)}
            />
          ))}
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-xl border border-line bg-subtle/50 p-3 text-[11px] leading-5 text-ink-2">
          <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
          没有识别到明确角色；可以选已有角色卡，或让 AI 根据内容设计一个。
        </div>
      )}

      {selectedCandidate && !selectedCandidateImage ? (
        <p className={cn('text-[11px] text-warn')}>这个角色没有可用的参考图，一致性会弱一些。</p>
      ) : null}

      {state.charactersError ? (
        <p className="text-[11px] leading-4 text-warn">读取角色卡失败：{state.charactersError}</p>
      ) : null}
    </fieldset>
  )
}
