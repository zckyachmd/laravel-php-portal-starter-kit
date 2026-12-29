import { useEffect, useRef } from 'react'
import { useConnectionSnapshot } from '../api/use-connection'
import {
  initialConnectionFeedback,
  observeConnectionFeedback,
} from '../api/connection-feedback-state'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'
import { notifyPortal } from '@/components/shared/notify-portal'

export function ConnectionFeedback({ blocked }: { blocked: boolean }) {
  const { browserOnline, api, realtime } = useConnectionSnapshot()
  const previous = useRef(initialConnectionFeedback)
  const { t } = useAuthLanguage()
  useEffect(() => {
    const { state, notice } = observeConnectionFeedback(previous.current, {
      browserOnline,
      api,
      realtime,
      blocked,
    })
    previous.current = state
    if (!notice) return
    notifyPortal({
      operationId: 'portal.connection',
      variant:
        notice === 'restored' || notice === 'live-restored'
          ? 'success'
          : 'warning',
      title:
        notice === 'restored'
          ? t('Connection restored', 'Koneksi pulih')
          : notice === 'live-restored'
            ? t('Live updates restored', 'Pembaruan langsung kembali aktif')
            : notice === 'live-delayed'
              ? t('Live updates are delayed', 'Pembaruan langsung tertunda')
              : t('Connection interrupted', 'Koneksi terputus'),
      description:
        notice === 'interrupted'
          ? t(
              'Changes cannot be saved until access is checked again.',
              'Perubahan tidak dapat disimpan hingga akses diperiksa kembali.',
            )
          : undefined,
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
  }, [browserOnline, api, realtime, blocked, t])
  return null
}
