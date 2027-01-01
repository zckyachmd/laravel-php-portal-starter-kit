import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  defaultDockMode,
  pageActionDetail,
  pageActionLabels,
  pageActionState,
  nextDockScroll,
  dockScrollSample,
  dockAutoAvailable,
  DOCK_SETTLE_MS,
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
  assert.equal(pageActionDetail(english, 'clean'), '')
  assert.equal(pageActionDetail(indonesian, 'clean'), '')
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
  r = nextDockScroll(r.tracker, sample(24), false, false)
  assert.equal(r.action, 'collapse')
  // Rebase when the dock shrinks and the scrollport gains height.
  r = nextDockScroll(r.tracker, sample(24, 560), true, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(80, 560), true, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(67, 560), true, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(48, 560), true, false)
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
  r = nextDockScroll(r.tracker, sample(660), true, false)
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

test('small reversals do not promote touch jitter to a new dock state', () => {
  let r = nextDockScroll(null, sample(100), false, false)
  for (const top of [112, 107, 117, 111, 120, 115]) {
    r = nextDockScroll(r.tracker, sample(top), false, false)
    assert.equal(r.action, null)
  }
  r = nextDockScroll(r.tracker, sample(125), false, false)
  assert.equal(r.action, 'collapse')
  for (const top of [143, 135, 141, 130, 139, 126]) {
    r = nextDockScroll(r.tracker, sample(top), true, false)
    assert.equal(r.action, null)
  }
  r = nextDockScroll(r.tracker, sample(95), true, false)
  assert.equal(r.action, 'expand')
})

test('expanded mobile dock has a clearance zone before the end to avoid a resize bounce', () => {
  let r = nextDockScroll(null, sample(500), false, false, 144)
  r = nextDockScroll(r.tracker, sample(570), false, false, 144)
  assert.equal(r.action, null)
  // Retreating from the end permits a later intentional downward scroll.
  r = nextDockScroll(r.tracker, sample(420), false, false, 144)
  r = nextDockScroll(r.tracker, sample(450), false, false, 144)
  assert.equal(r.action, 'collapse')
  r = nextDockScroll(r.tracker, sample(450, 580), true, false, 144)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(470, 580), true, false, 144)
  assert.equal(r.action, null)
})

test('clamp browser rubber-band overscroll to the actual scroll range', () => {
  const mock = (scrollTop: number) =>
    ({ scrollTop, clientHeight: 500, scrollHeight: 1200 }) as HTMLElement
  assert.equal(dockScrollSample(mock(-30)).top, 0)
  assert.equal(dockScrollSample(mock(750)).top, 700)
})

test('auto requires at least 1.5 expanded viewports of natural overflow, with exit hysteresis', () => {
  assert.equal(dockAutoAvailable(sample(0, 700, 950), false), false)
  assert.equal(dockAutoAvailable(sample(0, 700, 950), true), false)
  // Even one full additional viewport is still too short for Auto.
  assert.equal(dockAutoAvailable(sample(0, 700, 1400), false), false)
  assert.equal(dockAutoAvailable(sample(0, 700, 1749), false), false)
  assert.equal(dockAutoAvailable(sample(0, 700, 1750), false), true)
  // A small change around the entry threshold does not remove the control.
  assert.equal(dockAutoAvailable(sample(0, 700, 1749), true), true)
  assert.equal(dockAutoAvailable(sample(0, 700, 1540), true), true)
  assert.equal(dockAutoAvailable(sample(0, 700, 1539), true), false)
  assert.equal(dockAutoAvailable(sample(0, 300, 749), false), false)
  assert.equal(dockAutoAvailable(sample(0, 300, 750), false), true)
})

test('pending collapse clears on meaningful reversal before the 220ms gesture settles', () => {
  assert.ok(DOCK_SETTLE_MS >= 200)
  let r = nextDockScroll(null, sample(100), false, false)
  r = nextDockScroll(r.tracker, sample(250), false, false)
  assert.equal(r.action, 'collapse')
  r = nextDockScroll(r.tracker, sample(240), false, false)
  assert.equal(r.action, 'collapse')
  r = nextDockScroll(r.tracker, sample(215), false, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(210), false, false)
  assert.equal(r.action, null)
  r = nextDockScroll(r.tracker, sample(260), false, false)
  assert.equal(r.action, 'collapse')
  r = nextDockScroll(r.tracker, sample(271), false, true)
  assert.equal(r.action, null)
  assert.equal(r.tracker.travel, 0)
})
