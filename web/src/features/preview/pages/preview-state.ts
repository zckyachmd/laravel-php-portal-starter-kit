import { createContext, useContext } from 'react'
import type { ComponentProps } from 'react'
import type { ShellSpecimen } from './overlay-specimen'
type PreviewState = {
  shell: ComponentProps<typeof ShellSpecimen>
  reducedMotion: boolean
  setReducedMotion: (value: boolean) => void
}
export const PreviewStateContext = createContext<PreviewState | null>(null)
export function usePreviewState() {
  const state = useContext(PreviewStateContext)
  if (!state) throw new Error('Preview shell is not available')
  return state
}
