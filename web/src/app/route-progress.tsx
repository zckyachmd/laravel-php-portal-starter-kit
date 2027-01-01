import { useLayoutEffect, useState } from 'react'
import { router } from './router'
import { useDocumentLanguage } from './document-language'
import './route-progress.css'

import {
  createRouteProgressController,
  routeProgressStage as stage,
  type RouteProgressStatus,
} from './route-progress-controller'

export function RouteProgress() {
  const [status, setStatus] = useState<RouteProgressStatus | null>(null)
  const progress = status?.progress ?? null
  const language = useDocumentLanguage()
  useLayoutEffect(() => {
    const progress = createRouteProgressController(
      {
        timeout: (callback, delay) => window.setTimeout(callback, delay),
        cancelTimeout: (handle) => window.clearTimeout(handle),
        frame: (callback) => window.requestAnimationFrame(callback),
        cancelFrame: (handle) => window.cancelAnimationFrame(handle),
      },
      setStatus,
    )
    const unsubscribeStart = router.subscribe(
      'onBeforeNavigate',
      ({ fromLocation, toLocation }) =>
        progress.beforeNavigate(fromLocation, toLocation),
    )
    const unsubscribeLoading = router.subscribe(
      'onBeforeLoad',
      ({ toLocation }) => progress.advance(toLocation.href, stage.loading),
    )
    const unsubscribeLoaded = router.subscribe('onLoad', ({ toLocation }) =>
      progress.advance(toLocation.href, stage.loaded),
    )
    const unsubscribeMounting = router.subscribe(
      'onBeforeRouteMount',
      ({ toLocation }) => progress.advance(toLocation.href, stage.mounting),
    )
    const unsubscribeFinish = router.subscribe('onResolved', ({ toLocation }) =>
      progress.finish(toLocation.href),
    )
    // A lazy initial route may have started before this component mounts.
    if (
      router.state.status === 'pending' &&
      (!router.state.resolvedLocation ||
        router.state.location.pathname !==
          router.state.resolvedLocation.pathname)
    ) {
      progress.begin(router.state.location)
      progress.advance(router.state.location.href, stage.loading)
    }
    return () => {
      unsubscribeStart()
      unsubscribeLoading()
      unsubscribeLoaded()
      unsubscribeMounting()
      unsubscribeFinish()
      progress.dispose()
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
