import type { AnnouncementStatus } from './announcement-state'

/** Only existing, editable, valid drafts may offer the publish review path. */
export function announcementEditorActionState({
  status,
  valid,
  dirty,
  pinEdited,
  publishPinValid,
  canPublish,
  canSchedule = false,
  editable,
}: {
  status: AnnouncementStatus
  valid: boolean
  dirty: boolean
  pinEdited: boolean
  publishPinValid: boolean
  canPublish: boolean
  canSchedule?: boolean
  editable: boolean
}) {
  const choosePublish =
    status === 'draft' && canPublish && valid && publishPinValid
  const chooseSchedule =
    status === 'draft' && canSchedule && valid && publishPinValid
  return {
    // An untouched form is not an error. Actual validation still gates every save.
    dockValid: valid || (!dirty && !pinEdited),
    choosePublish,
    chooseSchedule,
    saveEnabled:
      editable && valid && (dirty || choosePublish || chooseSchedule),
    label:
      status === 'published'
        ? ('changes' as const)
        : canPublish || canSchedule
          ? ('save' as const)
          : ('draft' as const),
  }
}
