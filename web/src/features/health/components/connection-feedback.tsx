import { useEffect, useRef } from 'react'
import { useMeasuredConnection } from '../api/use-connection'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'
import { notifyPortal } from '@/components/shared/notify-portal'
import type { ConnectivityState } from '../api/connectivity-state'

function material(state: ConnectivityState) {
  return state === 'checking'
    ? null
    : state === 'connected' || state === 'online'
      ? 'ready'
      : state === 'offline' || state === 'unavailable'
        ? 'interrupted'
        : 'delayed'
}

export function ConnectionFeedback({ blocked }: { blocked: boolean }) {
  const measured = useMeasuredConnection()
  const current = material(
    blocked ? (measured === 'offline' ? 'offline' : 'unavailable') : measured,
  )
  const previous = useRef<ReturnType<typeof material>>(null)
  const { t } = useAuthLanguage()
  useEffect(() => {
    if (!current || current === previous.current) return
    const before = previous.current
    previous.current = current
    // A first observation is not a connection transition.
    if (!before) return
    notifyPortal({
      operationId: 'portal.connection',
      variant: current === 'ready' ? 'success' : 'warning',
      title:
        current === 'ready'
          ? t('Connection restored', 'Koneksi pulih')
          : current === 'delayed'
            ? t('Live updates are delayed', 'Pembaruan langsung tertunda')
            : t('Connection interrupted', 'Koneksi terputus'),
      description:
        current === 'interrupted'
          ? t(
              'Changes cannot be saved until access is checked again.',
              'Perubahan tidak dapat disimpan hingga akses diperiksa kembali.',
            )
          : undefined,
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
  }, [current, t])
  return null
}
