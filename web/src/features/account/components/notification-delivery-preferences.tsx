import { useQuery } from '@tanstack/react-query'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getNotificationPreferences } from '../api/account-notification-preferences'

export function NotificationDeliveryPreferences() {
  const accountId = useSessionIdentity().user?.id ?? ''
  return <DeliveryPreferences key={accountId} accountId={accountId} />
}

function DeliveryPreferences({ accountId }: { accountId: string }) {
  const { t } = useAuthLanguage()
  const queryKey = ['account', accountId, 'notification-preferences'] as const
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getNotificationPreferences(accountId, signal),
    enabled: !!accountId,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const prefs =
    query.data?.account_id === accountId && !query.isError
      ? query.data
      : undefined

  const exports = prefs?.categories.find(
    (category) => category.key === 'export_jobs',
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
          <div className="space-y-3 pt-3">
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
