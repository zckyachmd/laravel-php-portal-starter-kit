import { createContext } from 'react'

export type PageActionDockState =
  'clean' | 'dirty' | 'invalid' | 'busy' | 'conflict'
export type DockMode = 'auto' | 'pinned'
export const defaultDockMode: DockMode = 'pinned'
export type Labels = {
  showActions: string
  pinActions: string
  unpinActions: string
}
export const defaultLabels: Labels = {
  showActions: 'Show actions',
  pinActions: 'Lock actions (Auto)',
  unpinActions: 'Unlock actions (Pinned)',
}

type Translate = (en: string, id: string) => string
export function pageActionLabels(t: Translate): Labels {
  return {
    showActions: t('Show actions', 'Tampilkan tindakan'),
    pinActions: t('Lock actions (Auto)', 'Kunci tindakan (Otomatis)'),
    unpinActions: t(
      'Unlock actions (Pinned)',
      'Buka kunci tindakan (Terkunci)',
    ),
  }
}
export function pageActionState({
  dirty,
  busy,
  valid = true,
  conflict,
}: {
  dirty?: boolean
  busy?: boolean
  valid?: boolean
  conflict?: boolean
}): PageActionDockState {
  if (conflict) return 'conflict'
  if (!valid) return 'invalid'
  if (busy) return 'busy'
  return dirty ? 'dirty' : 'clean'
}
export function pageActionDetail(
  t: Translate,
  state: PageActionDockState,
): string {
  switch (state) {
    case 'conflict':
      return t('Changes conflict', 'Konflik perubahan')
    case 'invalid':
      return t('Resolve highlighted fields', 'Perbaiki kolom yang ditandai')
    case 'busy':
      return t('Please wait', 'Harap tunggu')
    case 'dirty':
      return t('Unsaved changes', 'Perubahan belum disimpan')
    case 'clean':
      return ''
  }
}

/** Auto mode follows deliberate travel, not the geometry changes caused by the dock itself. */
export type DockScrollSample = {
  top: number
  viewport: number
  content: number
}
export const DOCK_SETTLE_MS = 220

export type DockScrollTracker = {
  sample: DockScrollSample
  travel: number
}

export function dockScrollSample(scrollport: HTMLElement): DockScrollSample {
  const viewport = scrollport.clientHeight
  const content = scrollport.scrollHeight
  return {
    top: Math.max(0, Math.min(scrollport.scrollTop, content - viewport)),
    viewport,
    content,
  }
}

/** Use the expanded viewport, never the temporarily enlarged collapsed viewport. */
export function dockAutoAvailable(sample: DockScrollSample, previous: boolean) {
  const overflow = Math.max(0, sample.content - sample.viewport)
  const threshold = previous
    ? Math.max(240, sample.viewport * 1.2)
    : Math.max(320, sample.viewport * 1.5)
  return sample.viewport > 0 && overflow >= threshold
}

export function dockDistanceFromEnd(sample: DockScrollSample) {
  return Math.max(0, sample.content - sample.viewport - sample.top)
}

export function nextDockScroll(
  previous: DockScrollTracker | null,
  sample: DockScrollSample,
  collapsed: boolean,
  blocked: boolean,
  collapseClearance = 64,
): {
  tracker: DockScrollTracker
  action: 'expand' | 'collapse' | null
  preserveEnd: boolean
} {
  const reset = {
    tracker: { sample, travel: 0 },
    action: null,
    preserveEnd: false,
  }
  if (
    blocked ||
    !previous ||
    previous.sample.viewport !== sample.viewport ||
    previous.sample.content !== sample.content
  )
    return reset

  const remaining = dockDistanceFromEnd(sample)
  // Keep an expanded dock close enough to the end that shrinking it would
  // immediately hit the end zone. This avoids a collapse/expand bounce.
  if (
    sample.top <= 2 ||
    remaining <= (collapsed ? 48 : Math.max(64, collapseClearance))
  ) {
    return collapsed
      ? { ...reset, action: 'expand', preserveEnd: remaining <= 2 }
      : reset
  }
  const delta = sample.top - previous.sample.top
  // Only accumulate travel toward the opposite state. Small reversals cancel
  // travel instead of repeatedly toggling during a touch/momentum gesture.
  const travel = collapsed
    ? Math.max(-64, Math.min(0, previous.travel + delta))
    : Math.min(48, Math.max(0, previous.travel + delta))
  // A candidate can change during momentum. The caller commits it only after
  // the entire gesture settles, not on the event that crosses the threshold.
  const tracker = { sample, travel }
  if (!collapsed && travel >= 24)
    return { ...reset, tracker, action: 'collapse' }
  if (collapsed && travel <= -32) return { ...reset, tracker, action: 'expand' }
  return { ...reset, tracker }
}

export const PageActionDockHostContext = createContext<{
  host: HTMLDivElement | null
  scrollport: HTMLElement | null
  reportStickyDock?: (active: boolean) => void
} | null>(null)
