import { useEffect, useRef } from 'react'
import { hasActiveSessionMutation } from '@/services/api/session-mutation'
import { hasActiveAuthAction } from '@/features/auth/components/auth-action-state'
import { toast } from 'sonner'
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
      toast.info(t('Portal update available', 'Pembaruan Portal tersedia'), {
        id: 'portal.update',
        className: 'portal-update-toast',
        closeButton: false,
        duration: Infinity,
        description: t(
          'Reload when you are ready.',
          'Muat ulang saat Anda siap.',
        ),
        action: {
          label: t('Reload', 'Muat ulang'),
          onClick: () => {
            if (
              busy.current ||
              hasActiveSessionMutation() ||
              hasActiveAuthAction() ||
              document.querySelector('[aria-busy="true"]') ||
              !requestPortalUpdate(worker, () => {
                toast.warning(
                  t(
                    'Another Portal tab is open',
                    'Tab Portal lain masih terbuka',
                  ),
                  {
                    id: 'portal.update.guard',
                    className: 'portal-update-toast',
                    closeButton: false,
                    description: t(
                      'Finish work and close other Portal tabs before updating.',
                      'Selesaikan pekerjaan dan tutup tab Portal lain sebelum memperbarui.',
                    ),
                    action: {
                      label: t('Review update', 'Tinjau pembaruan'),
                      onClick: show,
                    },
                  },
                )
              })
            ) {
              toast.warning(
                t(
                  'Finish your current work first',
                  'Selesaikan pekerjaan Anda terlebih dahulu',
                ),
                {
                  id: 'portal.update.guard',
                  className: 'portal-update-toast',
                  closeButton: false,
                  description: t(
                    'Save or discard your changes before reloading.',
                    'Simpan atau buang perubahan sebelum memuat ulang.',
                  ),
                  action: {
                    label: t('Review update', 'Tinjau pembaruan'),
                    onClick: show,
                  },
                },
              )
            }
          },
        },
        cancel: { label: t('Later', 'Nanti'), onClick: () => {} },
      })
    show()
  }, [worker, blocked, t])
  return null
}
