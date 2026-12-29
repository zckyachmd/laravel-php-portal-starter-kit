import { useLayoutEffect, useState } from 'react'
import { router } from './router'
import { useDocumentLanguage } from './document-language'
import './route-progress.css'

const minimumVisibleMs = 160

export function RouteProgress() {
  const [visible, setVisible] = useState(false)
  const language = useDocumentLanguage()
  useLayoutEffect(() => {
    let target: string | null = null
    let shownAt = 0
    let timer: number | undefined
    function begin(href: string) {
      window.clearTimeout(timer)
      target = href
      if (!shownAt) {
        shownAt = performance.now()
        setVisible(true)
      }
    }
    function finish(href: string) {
      if (target !== href) return
      target = null
      timer = window.setTimeout(
        () => {
          if (target !== null) return
          shownAt = 0
          setVisible(false)
        },
        Math.max(0, minimumVisibleMs - (performance.now() - shownAt)),
      )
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
    const unsubscribeFinish = router.subscribe('onResolved', ({ toLocation }) =>
      finish(toLocation.href),
    )
    // On a hard reload a lazy initial route may already have started.
    if (
      router.state.status === 'pending' &&
      router.state.location.href !== router.state.resolvedLocation?.href
    )
      begin(router.state.location.href)
    return () => {
      unsubscribeStart()
      unsubscribeFinish()
      window.clearTimeout(timer)
    }
  }, [])
  if (!visible) return null
  return (
    <div
      data-route-progress
      className="portal-route-progress"
      role="progressbar"
      aria-label={language === 'id' ? 'Memuat halaman' : 'Loading page'}
    />
  )
}
