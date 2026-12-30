import { useEffect, useState } from 'react'
/** Only wake at known expiry (or on resume); avoid polling a clock in every row. */
export function useExportExpiryClock(
  expiries: readonly (string | undefined)[],
) {
  const key = [...new Set(expiries.filter(Boolean))].sort().join('|')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer: number | undefined
    const dates = key.split('|').map(Date.parse).filter(Number.isFinite)
    function refresh() {
      window.clearTimeout(timer)
      const instant = Date.now()
      setNow(instant)
      const next = dates
        .filter((date) => date > instant)
        .sort((a, b) => a - b)[0]
      if (next !== undefined)
        timer = window.setTimeout(
          refresh,
          Math.min(next - instant + 10, 2_147_000_000),
        )
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [key])
  return now
}
