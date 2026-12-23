export interface PreviewDraft {
  name: string
  description: string
  enabled: boolean
}

export function previewDraftState(saved: PreviewDraft, draft: PreviewDraft) {
  return {
    dirty:
      draft.name !== saved.name ||
      draft.description !== saved.description ||
      draft.enabled !== saved.enabled,
    valid: !!draft.name.trim(),
  }
}
