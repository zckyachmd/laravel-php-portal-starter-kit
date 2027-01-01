import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import {
  advanceToastClock,
  portalToastPresentation,
  portalToastDismissLabel,
  portalToastVariants,
  portalToastActionLayout,
  toastClockPaused,
} from '../src/components/shared/portal-toast-state.ts'

test('all toast variants use one timer, icon and dismissal contract', () => {
  for (const variant of portalToastVariants) {
    const model = portalToastPresentation({ variant })
    assert.equal(model.variant, variant)
    assert.equal(model.icon, variant !== 'plain')
    assert.equal(model.duration, variant === 'loading' ? null : 6000)
    assert.equal(model.closeButton, variant !== 'loading')
    assert.equal(model.dismissible, variant !== 'loading')
  }
  assert.equal(
    portalToastPresentation({ variant: 'success', showIcon: false }).icon,
    false,
  )
  assert.equal(portalToastPresentation({ duration: null }).duration, null)
  assert.equal(portalToastPresentation({ duration: Infinity }).duration, null)
  assert.equal(portalToastPresentation({ duration: 0 }).duration, null)
  assert.equal(portalToastPresentation({ duration: 1200 }).duration, 1200)
  assert.equal(
    portalToastPresentation({ closeButton: false }).closeButton,
    false,
  )
  assert.equal(
    portalToastPresentation({ dismissible: false, closeButton: true })
      .closeButton,
    false,
  )
})

test('compact action slot is explicit and never displaces a reserved close control', () => {
  assert.equal(
    portalToastActionLayout({ hasActions: false, closeButton: false }),
    undefined,
  )
  assert.equal(
    portalToastActionLayout({ hasActions: true, closeButton: false }),
    'stacked',
  )
  assert.equal(
    portalToastActionLayout({
      requested: 'compact',
      hasActions: true,
      closeButton: false,
    }),
    'compact',
  )
  assert.equal(
    portalToastActionLayout({
      requested: 'compact',
      hasActions: true,
      closeButton: true,
    }),
    'stacked',
  )
})

test('timer advances only when its visible card is interactive and document is active', () => {
  const ready = {
    hidden: false,
    focused: false,
    hovered: false,
    touchHeld: false,
    mounted: true,
    visible: true,
    front: true,
    expanded: false,
    mobile: false,
  }
  assert.equal(toastClockPaused(ready), false)
  for (const flags of [
    { hidden: true },
    { focused: true },
    { hovered: true },
    { touchHeld: true },
    { visible: false },
    { mounted: false },
    { front: false },
    { mobile: true, front: false, expanded: true },
  ]) {
    assert.equal(toastClockPaused({ ...ready, ...flags }), true)
    assert.equal(
      advanceToastClock(1000, 500, toastClockPaused({ ...ready, ...flags })),
      1000,
    )
  }
  assert.equal(
    toastClockPaused({ ...ready, front: false, expanded: true }),
    false,
  )
  assert.equal(advanceToastClock(1000, 120, false), 880)
  assert.equal(advanceToastClock(1000, 1001, false), 0)
  assert.equal(advanceToastClock(1000, -50, false), 1000)
})

test('production operations use only shared feedback and a single Toaster, native variants are preview fallback only', () => {
  const root = new URL('../src/', import.meta.url)
  const files = readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  }).filter((entry) => entry.isFile() && /\.[jt]sx?$/.test(entry.name))
  let toasterMounts = 0
  for (const entry of files) {
    const path = entry.parentPath + '/' + entry.name
    if (path.includes('/features/preview/')) continue
    const source = readFileSync(path, 'utf8')
    if (/<Toaster\s/.test(source)) toasterMounts++
    if (
      !source.includes("from 'sonner'") ||
      path.endsWith('/notify-portal.tsx')
    )
      continue
    assert.doesNotMatch(
      source,
      /\btoast\.(?:success|error|warning|info|loading|promise|custom|message)\s*\(|\btoast\s*\(/,
      path,
    )
  }
  assert.equal(toasterMounts, 1)
})

test('shared dismiss copy follows the app language, including regional locales', () => {
  assert.equal(portalToastDismissLabel('id-ID'), 'Tutup notifikasi')
  assert.equal(portalToastDismissLabel('en-US'), 'Dismiss notification')
  assert.equal(portalToastDismissLabel(undefined), 'Dismiss notification')
})
