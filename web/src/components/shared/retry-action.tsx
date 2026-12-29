import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

/** Server-supplied cooldown only; no invented retry period or automatic replay. */
export function RetryAction({
  retry,
  until,
  translate: t,
}: {
  retry?: () => void
  until?: number
  translate: (en: string, id: string) => string
}) {
  const [now, setNow] = useState(Date.now)
  const remaining = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0
  useEffect(() => {
    if (!until) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [until])
  return (
    <Button
      className="min-h-11"
      disabled={!retry || remaining > 0}
      onClick={retry}
    >
      {remaining > 0
        ? t(
            'Retry in ' + remaining + 's',
            'Coba lagi dalam ' + remaining + ' dtk',
          )
        : t('Try again', 'Coba lagi')}
    </Button>
  )
}
