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
  const [status, setStatus] = useState<{
    navigation: number
    progress: number
  } | null>(null)
  const progress = status?.progress ?? null
  const language = useDocumentLanguage()
  useLayoutEffect(() => {
    let target: string | null = null
    let targetPathname: string | null = null
    let frame = 0
    let completion = 0
    let navigation = 0
    function clearCompletion() {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(completion)
    }
    function begin(href: string, pathname: string) {
      if (target === href) return
      // A canonical query redirect during a path navigation keeps the same progress.
      if (target !== null && targetPathname === pathname) {
        target = href
        return
      }
      clearCompletion()
      target = href
      targetPathname = pathname
      navigation += 1
      setStatus({ navigation, progress: stage.navigation })
    }
    function advance(href: string, value: number) {
      if (target !== href) return
      setStatus(
        (prior) =>
          prior && { ...prior, progress: Math.max(prior.progress, value) },
      )
    }
    function finish(href: string) {
      if (target !== href) return
      advance(href, stage.resolved)
      target = null
      targetPathname = null
      // Show the committed full-width state briefly after a paint, without delaying routing.
      const committed = navigation
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          completion = window.setTimeout(() => {
            if (target === null && committed === navigation) setStatus(null)
          }, 100)
        })
      })
    }
    const unsubscribeStart = router.subscribe(
      'onBeforeNavigate',
      ({ fromLocation, toLocation }) => {
        // Tabs, filters, pagination and inspector search state have local loading
        // feedback. Do not flash the route bar for a query-only change.
        if (!fromLocation || fromLocation.pathname !== toLocation.pathname) {
          begin(toLocation.href, toLocation.pathname)
        } else if (target !== null) {
          if (targetPathname === toLocation.pathname) target = toLocation.href
          else {
            // Returning to the committed path cancels an abandoned navigation.
            clearCompletion()
            target = null
            targetPathname = null
            setStatus(null)
          }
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
      (!router.state.resolvedLocation ||
        router.state.location.pathname !==
          router.state.resolvedLocation.pathname)
    ) {
      begin(router.state.location.href, router.state.location.pathname)
      advance(router.state.location.href, stage.loading)
    }
    return () => {
      unsubscribeStart()
      unsubscribeLoading()
      unsubscribeLoaded()
      unsubscribeMounting()
      unsubscribeFinish()
      clearCompletion()
    }
  }, [])
  if (progress === null) return null
  const text =
    progress === stage.resolved
      ? language === 'id'
        ? 'Navigasi selesai'
        : 'Navigation complete'
      : progress >= stage.loaded
        ? language === 'id'
          ? 'Menyiapkan rute'
          : 'Preparing route'
        : language === 'id'
          ? 'Memuat rute'
          : 'Loading route'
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
        key={status?.navigation}
        className="portal-route-progress-fill"
        style={{ width: progress + '%' }}
      />
    </div>
  )
}
