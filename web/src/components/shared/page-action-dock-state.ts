import { createContext } from 'react'

export type PageActionDockState =
  'clean' | 'dirty' | 'invalid' | 'busy' | 'conflict'
export type DockMode = 'auto' | 'pinned'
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

export const PageActionDockHostContext = createContext<{
  host: HTMLDivElement | null
  scrollport: HTMLElement | null
} | null>(null)
