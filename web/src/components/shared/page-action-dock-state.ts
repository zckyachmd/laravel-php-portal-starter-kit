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
  pinActions: 'Pin actions (Auto)',
  unpinActions: 'Unpin actions (Pinned)',
}

type Translate = (en: string, id: string) => string
export function pageActionLabels(t: Translate): Labels {
  return {
    showActions: t('Show actions', 'Tampilkan tindakan'),
    pinActions: t('Pin actions (Auto)', 'Sematkan tindakan (Otomatis)'),
    unpinActions: t(
      'Unpin actions (Pinned)',
      'Lepas sematan tindakan (Disematkan)',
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
      return t('No unsaved changes', 'Tidak ada perubahan belum disimpan')
  }
}

/** Auto mode follows deliberate travel, not the geometry changes caused by the dock itself. */
export type DockScrollSample = {
  top: number
  viewport: number
  content: number
}
export type DockScrollTracker = {
  sample: DockScrollSample
  travel: number
}

export function dockScrollSample(scrollport: HTMLElement): DockScrollSample {
  return {
    top: Math.max(0, scrollport.scrollTop),
    viewport: scrollport.clientHeight,
    content: scrollport.scrollHeight,
  }
}

export function dockDistanceFromEnd(sample: DockScrollSample) {
  return Math.max(0, sample.content - sample.viewport - sample.top)
}

export function nextDockScroll(
  previous: DockScrollTracker | null,
  sample: DockScrollSample,
  collapsed: boolean,
  blocked: boolean,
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
  if (sample.top <= 2 || remaining <= 64) {
    return collapsed
      ? { ...reset, action: 'expand', preserveEnd: remaining <= 2 }
      : reset
  }
  const delta = sample.top - previous.sample.top
  if (delta === 0)
    return { ...reset, tracker: { sample, travel: previous.travel } }
  const travel =
    Math.sign(delta) === Math.sign(previous.travel)
      ? previous.travel + delta
      : delta
  if (!collapsed && travel >= 10) return { ...reset, action: 'collapse' }
  if (collapsed && travel <= -10) return { ...reset, action: 'expand' }
  return { ...reset, tracker: { sample, travel } }
}

export const PageActionDockHostContext = createContext<{
  host: HTMLDivElement | null
  scrollport: HTMLElement | null
} | null>(null)
