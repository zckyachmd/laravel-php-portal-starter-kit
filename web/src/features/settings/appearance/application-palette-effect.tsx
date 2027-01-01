import { useLayoutEffect } from 'react'
import { useTheme } from '@/lib/theme-context'
import { useApplicationDescriptor } from '../api/application-settings-client'
import { isDefault, paletteStyles } from './palette'

export function ApplicationPaletteEffect() {
  const { resolvedTheme } = useTheme()
  const descriptor = useApplicationDescriptor(true)
  const palette = descriptor.data?.palette
  useLayoutEffect(() => {
    if (!palette || isDefault(palette)) return
    const root = document.documentElement
    const styles = paletteStyles(palette, resolvedTheme)
    for (const [key, value] of Object.entries(styles))
      root.style.setProperty(key, value)
    return () => {
      for (const key of Object.keys(styles)) root.style.removeProperty(key)
    }
  }, [palette, resolvedTheme])
  return null
}
