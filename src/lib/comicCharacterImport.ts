import type { ComicCharacter } from './comic'

export type ReferenceChoice = 'auto' | 'keep' | 'replace' | 'remove'

export function previewCharacterImport(
  current: ComicCharacter,
  source: ComicCharacter,
  choice: ReferenceChoice,
): Partial<ComicCharacter> {
  const patch: Partial<ComicCharacter> = {}
  if (source.description !== current.description) patch.description = source.description
  if (source.style && source.style !== current.style) patch.style = source.style
  const image =
    choice === 'remove'
      ? null
      : choice === 'replace'
        ? (source.referenceDataUrl ?? current.referenceDataUrl)
        : choice === 'keep'
          ? current.referenceDataUrl
          : (current.referenceDataUrl ?? source.referenceDataUrl)
  if (image !== current.referenceDataUrl) patch.referenceDataUrl = image
  return patch
}
