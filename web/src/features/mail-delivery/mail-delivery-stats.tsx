import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage } from '@/features/auth'
import type { MailDeliveryStats } from './mail-delivery-client'

export function MailDeliveryOverview({
  stats,
  pending,
}: {
  stats: MailDeliveryStats | null
  pending: boolean
}) {
  const { t, language } = useAuthLanguage()
  const number = new Intl.NumberFormat(language === 'id' ? 'id-ID' : 'en-US')
  const items = [
    { key: 'total', label: t('Total emails', 'Total email') },
    { key: 'accepted', label: t('SMTP accepted', 'Diterima SMTP') },
    { key: 'pending', label: t('Pending', 'Dalam proses') },
    { key: 'failed', label: t('Failed', 'Gagal') },
    { key: 'uncertain', label: t('Needs review', 'Perlu ditinjau') },
    { key: 'skipped', label: t('Skipped', 'Dilewati') },
  ] as const
  return (
    <section
      aria-label={t(
        'Email delivery totals for current filters',
        'Total pengiriman email untuk filter saat ini',
      )}
      aria-busy={pending}
      className="min-w-0 space-y-2"
    >
      <dl className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {items.map(({ key, label }) => (
          <div
            key={key}
            className="flex min-h-16 min-w-0 flex-col justify-center gap-1 rounded-lg border bg-card px-3 py-2.5"
          >
            <dt className="min-w-0 text-xs leading-4 text-muted-foreground">
              {label}
            </dt>
            <dd className="min-h-6 text-xl leading-6 font-semibold tabular-nums">
              {stats ? (
                number.format(stats[key])
              ) : pending ? (
                <Skeleton className="h-5 w-12" />
              ) : (
                <span aria-label={t('Unavailable', 'Tidak tersedia')}>—</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
