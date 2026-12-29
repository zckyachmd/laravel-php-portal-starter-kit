import { useEffect, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { router } from './router'
import './route-progress.css'

function DelayedProgress() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 120)
    return () => window.clearTimeout(timer)
  }, [])
  if (!visible) return null
  return (
    <div
      data-route-progress
      className="portal-route-progress"
      role="progressbar"
      aria-label={
        document.documentElement.lang === 'id'
          ? 'Memuat halaman'
          : 'Loading page'
      }
    />
  )
}

export function RouteProgress() {
  const pendingLocation = useRouterState({
    router,
    select: (state) =>
      (state.isLoading || state.status === 'pending') &&
      state.location.href !== state.resolvedLocation?.href
        ? state.location.href
        : null,
  })
  return pendingLocation ? <DelayedProgress key={pendingLocation} /> : null
}
