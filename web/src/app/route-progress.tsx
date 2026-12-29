import { useLayoutEffect, useState } from 'react'
import { router } from './router'
import { useDocumentLanguage } from './document-language'
import './route-progress.css'

// These are route lifecycle checkpoints, not estimated network transfer bytes.
const stage = {
  navigation: 20,
  loading: 35,
  loaded: 80,
  mounting: 90,
  resolved: 100,
} as const

export function RouteProgress() {
  const [progress, setProgress] = useState<number | null>(null)
  const language = useDocumentLanguage()
  useLayoutEffect(() => {
    let target: string | null = null
    let frame = 0
    function begin(href: string) {
      if (target === href) return
      window.cancelAnimationFrame(frame)
      target = href
      setProgress(stage.navigation)
    }
    function advance(href: string, value: number) {
      if (target !== href) return
      setProgress((prior) => Math.max(prior ?? 0, value))
    }
    function finish(href: string) {
      if (target !== href) return
      advance(href, stage.resolved)
      target = null
      // Allow the committed final state one paint; never delay route resolution.
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          if (target === null) setProgress(null)
        })
      })
    }
    const unsubscribeStart = router.subscribe(
      'onBeforeNavigate',
      ({ fromLocation, toLocation }) => {
        if (
          target !== null ||
          !fromLocation ||
          fromLocation.pathname !== toLocation.pathname ||
          fromLocation.searchStr !== toLocation.searchStr
        ) {
          begin(toLocation.href)
        }
      },
    )
    const unsubscribeLoading = router.subscribe(
      'onBeforeLoad',
      ({ toLocation }) => advance(toLocation.href, stage.loading),
    )
    const unsubscribeLoaded = router.subscribe('onLoad', ({ toLocation }) =>
      advance(toLocation.href, stage.loaded),
    )
    const unsubscribeMounting = router.subscribe(
      'onBeforeRouteMount',
      ({ toLocation }) => advance(toLocation.href, stage.mounting),
    )
    const unsubscribeFinish = router.subscribe('onResolved', ({ toLocation }) =>
      finish(toLocation.href),
    )
    // A lazy initial route may have started before this component mounts.
    if (
      router.state.status === 'pending' &&
      router.state.location.href !== router.state.resolvedLocation?.href
    ) {
      begin(router.state.location.href)
      advance(router.state.location.href, stage.loading)
    }
    return () => {
      unsubscribeStart()
      unsubscribeLoading()
      unsubscribeLoaded()
      unsubscribeMounting()
      unsubscribeFinish()
      window.cancelAnimationFrame(frame)
    }
  }, [])
  if (progress === null) return null
  const text =
    progress === stage.resolved
      ? language === 'id'
        ? 'Halaman siap'
        : 'Page ready'
      : progress >= stage.loaded
        ? language === 'id'
          ? 'Menyiapkan halaman'
          : 'Preparing page'
        : language === 'id'
          ? 'Memuat halaman'
          : 'Loading page'
  return (
    <div
      data-route-progress
      className="portal-route-progress"
      role="progressbar"
      aria-label={
        language === 'id' ? 'Progres navigasi' : 'Navigation progress'
      }
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
      aria-valuetext={text}
    >
      <div
        className="portal-route-progress-fill"
        style={{ width: progress + '%' }}
      />
    </div>
  )
}
