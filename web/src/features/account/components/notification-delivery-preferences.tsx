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

export function NotificationDeliveryPreferences({
  deviceActive,
  deviceAvailable,
}: {
  deviceActive: boolean
  deviceAvailable: boolean
}) {
  const accountId = useSessionIdentity().user?.id ?? ''
  return (
    <DeliveryPreferences
      key={accountId}
      accountId={accountId}
      deviceActive={deviceActive}
      deviceAvailable={deviceAvailable}
    />
  )
}

function DeliveryPreferences({
  accountId,
  deviceActive,
  deviceAvailable,
}: {
  accountId: string
  deviceActive: boolean
  deviceAvailable: boolean
}) {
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

  return (
    <section
      aria-labelledby="notification-delivery-heading"
      className="min-w-0"
    >
      <div className="flex items-center justify-between gap-2 border-b pb-2">
        <h3
          id="notification-delivery-heading"
          className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
        >
          {t('Delivery categories', 'Kategori pengiriman')}
        </h3>
      </div>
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
          <div className="space-y-1.5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-semibold text-sm">
                {t('Account & Security', 'Akun & keamanan')}
              </h4>
              <span className="rounded-md border bg-muted/40 px-1.5 py-0.5 text-xs text-muted-foreground">
                {t('Required in-app', 'Wajib dalam aplikasi')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {t(
                'Sign-in, password, recovery, authenticator, and passkey alerts.',
                'Peringatan masuk, kata sandi, pemulihan, autentikator, dan passkey.',
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'Browser push follows your enabled devices.',
                'Push browser mengikuti perangkat yang Anda aktifkan.',
              )}
              {deviceAvailable && (
                <span className="block mt-1">
                  {deviceActive
                    ? t('Active on this device.', 'Aktif pada perangkat ini.')
                    : t('Off on this device.', 'Nonaktif pada perangkat ini.')}
                </span>
              )}
            </p>
          </div>
          {prefs?.categories
            .filter((category) => category.key === 'export_jobs')
            .map((category) => {
              const push = category.channels.find(
                (channel) => channel.key === 'browser_push',
              )
              return (
                <div
                  key={category.key}
                  className="min-w-0 space-y-2 border-t py-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h4
                      id="notification-export-heading"
                      className="font-semibold text-sm"
                    >
                      {t('Export & job updates', 'Pembaruan ekspor & proses')}
                    </h4>
                    <span className="rounded-md border bg-muted/40 px-1.5 py-0.5 text-xs text-muted-foreground">
                      {t('Required in-app', 'Wajib dalam aplikasi')}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {t(
                      'Ready exports always appear in Notifications, including when browser push is off.',
                      'Ekspor yang siap selalu muncul di Notifikasi, termasuk saat push browser nonaktif.',
                    )}
                  </p>
                  {push && (
                    <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2">
                      <div className="min-w-0 space-y-1">
                        <p
                          id="notification-export-push-label"
                          className="text-sm font-medium"
                        >
                          {t('Browser push', 'Push browser')}
                        </p>
                        <p
                          id="notification-export-push-description"
                          className="text-xs text-muted-foreground"
                        >
                          {!push.available
                            ? t(
                                'Unavailable now. Saved preferences are retained.',
                                'Saat ini tidak tersedia. Preferensi tersimpan tetap dipertahankan.',
                              )
                            : deviceActive
                              ? t(
                                  'Optional, applies to enabled devices.',
                                  'Opsional, berlaku pada perangkat yang diaktifkan.',
                                )
                              : t(
                                  'Optional, only delivered to enabled devices.',
                                  'Opsional, hanya dikirim ke perangkat yang diaktifkan.',
                                )}
                        </p>
                      </div>
                      {push.configurable ? (
                        <div className="flex min-h-11 shrink-0 items-center">
                          <Switch
                            aria-labelledby="notification-export-heading notification-export-push-label"
                            aria-describedby="notification-export-push-description"
                            checked={push.enabled}
                            disabled={pending || query.isFetching}
                            onCheckedChange={(enabled) =>
                              void change(category, push, enabled)
                            }
                          />
                        </div>
                      ) : (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {t('Unavailable', 'Tidak tersedia')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          {!prefs && !query.isPending && (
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
      <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
        {t(
          'Required security and recovery emails are managed separately.',
          'Email keamanan dan pemulihan wajib dikelola secara terpisah.',
        )}
      </p>
    </section>
  )
}
