import { useEffect, useRef } from 'react'
import { hasActiveSessionMutation } from '@/services/api/session-mutation'
import { hasActiveAuthAction } from '@/features/auth/components/auth-action-state'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useIsMutating } from '@tanstack/react-query'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'
import { requestPortalUpdate, usePortalUpdate } from '@/lib/portal-pwa'

export function PortalUpdateFeedback({ blocked }: { blocked: boolean }) {
  const worker = usePortalUpdate()
  const mutating = useIsMutating()
  const { t } = useAuthLanguage()
  const shown = useRef<ServiceWorker | null>(null)
  const busy = useRef(false)
  useEffect(() => {
    busy.current = blocked || mutating > 0
  }, [blocked, mutating])
  useEffect(() => {
    if (blocked) {
      shown.current = null
      return
    }
    if (!worker || shown.current === worker) return
    shown.current = worker
    const show = () =>
      notifyPortal({
        title: t('Portal update available', 'Pembaruan Portal tersedia'),
        variant: 'info',
        operationId: 'portal.update',
        closeButton: false,
        actionLayout: 'compact',
        duration: null,
        description: t(
          'Save work and close other Portal tabs or windows. Updating reloads this one.',
          'Simpan pekerjaan dan tutup tab atau jendela Portal lain. Pembaruan akan memuat ulang.',
        ),
        action: {
          label: t('Update', 'Perbarui'),
          onSelect: () => {
            if (
              busy.current ||
              hasActiveSessionMutation() ||
              hasActiveAuthAction() ||
              document.querySelector('[aria-busy="true"]') ||
              !requestPortalUpdate(worker, () => {
                notifyPortal({
                  title: t(
                    'Close other Portal tabs or windows',
                    'Tutup tab atau jendela Portal lain',
                  ),
                  variant: 'warning',
                  operationId: 'portal.update.guard',
                  closeButton: false,
                  description: t(
                    'Save work in other Portal tabs or windows, close them, then retry.',
                    'Simpan pekerjaan di tab atau jendela Portal lain, tutup, lalu coba lagi.',
                  ),
                  action: {
                    label: t('Review update', 'Tinjau pembaruan'),
                    onSelect: show,
                  },
                })
              })
            ) {
              notifyPortal({
                title: t(
                  'Finish your current work first',
                  'Selesaikan pekerjaan Anda terlebih dahulu',
                ),
                variant: 'warning',
                operationId: 'portal.update.guard',
                closeButton: false,
                description: t(
                  'Save or discard your changes before updating.',
                  'Simpan atau buang perubahan sebelum memperbarui.',
                ),
                action: {
                  label: t('Review update', 'Tinjau pembaruan'),
                  onSelect: show,
                },
              })
            }
          },
        },
        cancel: { label: t('Later', 'Nanti'), onSelect: () => {} },
      })
    show()
  }, [worker, blocked, t])
  return null
}
