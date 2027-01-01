import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { announcementEditorActionState } from '../src/features/announcements/announcement-editor-action-state.ts'

const ready = {
  status: 'draft' as const,
  valid: true,
  dirty: true,
  pinEdited: false,
  publishPinValid: true,
  canPublish: true,
  editable: true,
}
test('pristine empty create is clean, but invalid data never enables saving or publication', () => {
  const empty = announcementEditorActionState({
    ...ready,
    dirty: false,
    valid: false,
  })
  assert.equal(empty.dockValid, true)
  assert.equal(empty.saveEnabled, false)
  assert.equal(empty.choosePublish, false)
  assert.equal(
    announcementEditorActionState({ ...ready, valid: false }).dockValid,
    false,
  )
  assert.equal(
    announcementEditorActionState({
      ...ready,
      dirty: false,
      valid: false,
      pinEdited: true,
    }).dockValid,
    false,
  )
})
test('valid draft with publish authority chooses save or publish; only draft-author may save directly', () => {
  assert.deepEqual(announcementEditorActionState(ready), {
    dockValid: true,
    choosePublish: true,
    chooseSchedule: false,
    saveEnabled: true,
    label: 'save',
  })
  assert.equal(
    announcementEditorActionState({ ...ready, dirty: false }).saveEnabled,
    true,
  )
  assert.deepEqual(
    announcementEditorActionState({ ...ready, canPublish: false }),
    {
      dockValid: true,
      choosePublish: false,
      chooseSchedule: false,
      saveEnabled: true,
      label: 'draft',
    },
  )
  assert.equal(
    announcementEditorActionState({ ...ready, canPublish: false, dirty: false })
      .saveEnabled,
    false,
  )
})
test('expired timed pin cannot be published; published edits cannot publish twice', () => {
  assert.equal(
    announcementEditorActionState({ ...ready, publishPinValid: false })
      .choosePublish,
    false,
  )
  assert.equal(
    announcementEditorActionState({ ...ready, publishPinValid: false })
      .saveEnabled,
    true,
  )
  assert.deepEqual(
    announcementEditorActionState({ ...ready, status: 'published' }),
    {
      dockValid: true,
      choosePublish: false,
      chooseSchedule: false,
      saveEnabled: true,
      label: 'changes',
    },
  )
  assert.equal(
    announcementEditorActionState({
      ...ready,
      status: 'published',
      dirty: false,
    }).saveEnabled,
    false,
  )
  assert.equal(
    announcementEditorActionState({ ...ready, editable: false }).saveEnabled,
    false,
  )
})
test('single editor save button uses choice and retains separate authoritative review and identity proof', () => {
  const editor = readFileSync(
    new URL(
      '../src/features/announcements/components/announcement-editor.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const management = readFileSync(
    new URL(
      '../src/features/announcements/pages/announcement-management-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.equal(editor.includes("t('Review & publish'"), false)
  assert.ok(editor.includes('onClick={requestSave}'))
  assert.ok(editor.includes("t('Save as draft'"))
  assert.ok(editor.includes('onReviewPublish()'))
  assert.ok(
    management.includes('reviewAnnouncementMutation(team, row, version, kind)'),
  )
  assert.ok(management.includes('<AccessProofDialog'))
  assert.ok(
    management.includes(
      'await commitAnnouncementMutation(team, activeReview.value)',
    ),
  )
})
