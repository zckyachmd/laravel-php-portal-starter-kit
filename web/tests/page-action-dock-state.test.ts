import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  defaultDockMode,
  pageActionDetail,
  pageActionLabels,
  pageActionState,
  nextDockScroll,
  dockDistanceFromEnd,
  type DockScrollSample,
} from '../src/components/shared/page-action-dock-state.ts'

test('new docks default to pinned, with explicit Auto still supported', () => {
  assert.equal(defaultDockMode, 'pinned')
})

test('page action state reflects conflict, invalid, busy and dirty before clean', () => {
  assert.equal(pageActionState({}), 'clean')
  assert.equal(pageActionState({ dirty: true }), 'dirty')
  assert.equal(pageActionState({ dirty: true, busy: true }), 'busy')
  assert.equal(
    pageActionState({ dirty: true, valid: false, busy: true }),
    'invalid',
  )
  assert.equal(
    pageActionState({ dirty: true, valid: false, conflict: true, busy: true }),
    'conflict',
  )
})

test('page action labels preserve locale-specific status and mode names', () => {
  const english = (en: string) => en
  const indonesian = (_: string, id: string) => id
  assert.equal(pageActionDetail(english, 'clean'), 'No unsaved changes')
  assert.equal(
    pageActionDetail(indonesian, 'dirty'),
    'Perubahan belum disimpan',
  )
  assert.equal(pageActionDetail(indonesian, 'conflict'), 'Konflik perubahan')
  assert.equal(pageActionLabels(english).showActions, 'Show actions')
  assert.equal(pageActionLabels(indonesian).showActions, 'Tampilkan tindakan')
  assert.notEqual(
    pageActionLabels(indonesian).pinActions,
    pageActionLabels(indonesian).unpinActions,
  )
})

const sample = (
  top: number,
  viewport = 500,
  content = 1200,
): DockScrollSample => ({ top, viewport, content })

test('Auto collapses only after deliberate downward travel and expands after upward travel', () => {
  let r = nextDockScroll(null, sample(0), false, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(5), false, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(10), false, false)
  assert.equal(r.action, 'collapse')
  // Rebase when the dock shrinks and the scrollport gains height.
  r = nextDockScroll(r.tracker, sample(10, 560), true, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(40, 560), true, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(35, 560), true, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(30, 560), true, false)
  assert.equal(r.action, 'expand')
})

test('Auto treats geometry and focus/safety changes as baselines, not scroll intent', () => {
  let r = nextDockScroll(null, sample(100), false, false)
  r = nextDockScroll(r.tracker, sample(108), false, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(200, 600), false, false)
  assert.equal(r.action, null)
  assert.equal(r.tracker.travel, 0)
  r = nextDockScroll(r.tracker, sample(270, 600, 1600), false, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(400, 600, 1600), false, true)
  assert.equal(r.action, null)
  assert.equal(r.tracker.travel, 0)
  r = nextDockScroll(r.tracker, sample(401, 600, 1600), false, false)
  assert.equal(r.action, null)
})

test('Auto expands on top or near end, preserving only the actual end anchor', () => {
  let r = nextDockScroll(null, sample(500), true, false)
  r = nextDockScroll(r.tracker, sample(650), true, false)
  assert.equal(r.action, 'expand')
  assert.equal(r.preserveEnd, false)
  r = nextDockScroll(r.tracker, sample(700), true, false)
  assert.equal(r.action, 'expand')
  assert.equal(r.preserveEnd, true)
  assert.equal(dockDistanceFromEnd(sample(703)), 0)
  r = nextDockScroll(r.tracker, sample(0), true, false)
  assert.equal(r.action, 'expand')
  assert.equal(r.preserveEnd, false)
})
