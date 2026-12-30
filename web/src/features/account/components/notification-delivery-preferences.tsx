import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiHttpError } from '@/services/api/client'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../api/account-notification-preferences'
import type { AccountNotificationPreferences } from '@/services/api/generated/accountNotificationPreferences'

type Category = AccountNotificationPreferences['categories'][number]
type Channel = Category['channels'][number]

export function NotificationDeliveryPreferences() {
  const accountId = useSessionIdentity().user?.id ?? ''
  return <DeliveryPreferences key={accountId} accountId={accountId} />
}

function DeliveryPreferences({ accountId }: { accountId: string }) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const queryKey = ['account', accountId, 'notification-preferences'] as const
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getNotificationPreferences(accountId, signal),
    enabled: !!accountId,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const saving = useRef(false)
  const mounted = useRef(true)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const prefs =
    query.data?.account_id === accountId && !query.isError
      ? query.data
      : undefined

  async function change(
    category: Category,
    channel: Channel,
    enabled: boolean,
  ) {
    if (
      !prefs ||
      query.isFetching ||
      saving.current ||
      category.key !== 'export_jobs' ||
      channel.key !== 'browser_push' ||
      (!channel.available && enabled) ||
      !channel.configurable ||
      !navigator.onLine
    )
      return
    saving.current = true
    setPending(true)
    try {
      await client.cancelQueries({ queryKey, exact: true })
      const next = await updateNotificationPreferences({
        account_id: accountId,
        version: prefs.version,
        changes: [
          { category: 'export_jobs', channel: 'browser_push', enabled },
        ],
      })
      if (!mounted.current) return
      client.setQueryData(queryKey, next)
      notifyPortal({
        operationId: 'account.notification-preferences.save',
        variant: 'success',
        title: t(
          'Notification preferences saved',
          'Preferensi notifikasi tersimpan',
        ),
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    } catch (error) {
      if (!mounted.current) return
      notifyPortal({
        operationId: 'account.notification-preferences.save',
        variant: 'error',
        title: t(
          'Could not save notification preferences',
          'Preferensi notifikasi gagal disimpan',
        ),
        description:
          error instanceof ApiHttpError && error.status === 409
            ? t(
                'Preferences changed. Review the latest settings and try again.',
                'Preferensi berubah. Periksa pengaturan terbaru dan coba lagi.',
              )
            : t(
                'Check the current settings and try again.',
                'Periksa pengaturan saat ini dan coba lagi.',
              ),
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
      await query.refetch()
    } finally {
      saving.current = false
      if (mounted.current) setPending(false)
    }
  }

  const exports = prefs?.categories.find(
    (category) => category.key === 'export_jobs',
  )
  const push = exports?.channels.find(
    (channel) => channel.key === 'browser_push',
  )

  return (
    <section
      aria-labelledby="notification-delivery-heading"
      className="min-w-0"
    >
      <h3
        id="notification-delivery-heading"
        className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
      >
        {t('Required in-app alerts', 'Notifikasi wajib dalam aplikasi')}
      </h3>
      {query.isPending ? (
        <div
          role="status"
          aria-label={t(
            'Loading notification preferences',
            'Memuat preferensi notifikasi',
          )}
          className="space-y-2 py-4"
          aria-busy="true"
        >
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-6 w-32" />
        </div>
      ) : (
        <>
          <div className="space-y-3 border-b py-3">
            <div className="space-y-0.5">
              <h4 className="text-sm font-semibold">
                {t('Account & Security', 'Akun & keamanan')}
              </h4>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Sign-in, password, recovery, authenticator, and passkey alerts.',
                  'Peringatan masuk, kata sandi, pemulihan, autentikator, dan passkey.',
                )}
              </p>
            </div>
            {exports && (
              <div className="space-y-0.5">
                <h4
                  id="notification-export-heading"
                  className="text-sm font-semibold"
                >
                  {t('Export & job updates', 'Pembaruan ekspor & proses')}
                </h4>
                <p className="text-sm text-muted-foreground">
                  {t(
                    'Ready exports always appear in Notifications.',
                    'Ekspor yang siap selalu muncul di Notifikasi.',
                  )}
                </p>
              </div>
            )}
          </div>
          {exports && push && (
            <div className="space-y-2 pt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t('Optional browser push', 'Push browser opsional')}
              </h3>
              <div className="flex min-w-0 items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p
                    id="notification-export-push-label"
                    className="text-sm font-semibold"
                  >
                    {t('Export updates', 'Pembaruan ekspor')}
                  </p>
                  <p
                    id="notification-export-push-description"
                    className="text-xs text-muted-foreground"
                  >
                    {push.available
                      ? t(
                          'Only on devices where push is enabled.',
                          'Hanya pada perangkat dengan push aktif.',
                        )
                      : t(
                          'Unavailable now. Saved preference is retained.',
                          'Saat ini tidak tersedia. Preferensi tersimpan dipertahankan.',
                        )}
                  </p>
                </div>
                {push.configurable ? (
                  <div className="flex min-h-11 shrink-0 items-center">
                    <Switch
                      aria-labelledby="notification-export-push-label"
                      aria-describedby="notification-export-push-description"
                      checked={push.enabled}
                      disabled={pending || query.isFetching}
                      onCheckedChange={(enabled) =>
                        void change(exports, push, enabled)
                      }
                    />
                  </div>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t('Unavailable', 'Tidak tersedia')}
                  </span>
                )}
              </div>
            </div>
          )}
          {!prefs && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
              <p role="status" className="text-xs text-muted-foreground">
                {t(
                  'Other notification preferences are unavailable.',
                  'Preferensi notifikasi lain tidak tersedia.',
                )}
              </p>
              <Button
                type="button"
                size="sm"
                variant="text"
                onClick={() => void query.refetch()}
              >
                {t('Retry', 'Coba lagi')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
