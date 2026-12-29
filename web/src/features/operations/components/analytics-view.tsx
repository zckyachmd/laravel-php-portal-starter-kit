import { Activity, BarChart3, ChevronRight, Info } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuthLanguage } from '@/features/auth'
import type { Analytics } from '../api/operations-client'
import { dailyTrend, dateLabel, operationDateTime } from '../operations-format'

export function CollectionBadge({
  status,
}: {
  status: Analytics['collection_status']
}) {
  const { t } = useAuthLanguage()
  const label =
    status === 'collecting'
      ? t('Collecting', 'Mengumpulkan')
      : status === 'disabled'
        ? t('Not collecting', 'Tidak mengumpulkan')
        : status === 'no_samples'
          ? t('No samples', 'Belum ada sampel')
          : t('Unavailable', 'Tidak tersedia')
  return (
    <Badge
      variant="outline"
      className={
        status === 'collecting'
          ? 'border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
          : 'text-muted-foreground'
      }
    >
      <span className="size-2 rounded-full bg-current" aria-hidden />
      {label}
    </Badge>
  )
}
export function AnalyticsEmpty({
  status,
}: {
  status: Analytics['collection_status']
}) {
  const { t } = useAuthLanguage()
  const [title, desc] =
    status === 'disabled'
      ? [
          t('No telemetry collected yet', 'Belum ada telemetri'),
          t(
            'Collection has not been configured. Usage and latency are unavailable, not zero.',
            'Pengumpulan belum dikonfigurasi. Penggunaan dan latensi belum tersedia, bukan nol.',
          ),
        ]
      : status === 'unavailable'
        ? [
            t('Telemetry unavailable', 'Telemetri tidak tersedia'),
            t(
              'No verified measurements are available for this selection.',
              'Tidak ada pengukuran terverifikasi untuk pilihan ini.',
            ),
          ]
        : [
            t(
              'No samples for this period',
              'Belum ada sampel pada periode ini',
            ),
            t(
              'Select another period or authorized scope. Missing measurements are not zero.',
              'Pilih periode atau cakupan berizin lain. Pengukuran yang belum ada bukan nol.',
            ),
          ]
  return (
    <Card className="gap-0 py-0">
      <CardContent className="flex min-h-48 flex-col items-center justify-center px-6 py-8 text-center">
        <BarChart3 aria-hidden className="mb-3 size-8 text-muted-foreground" />
        <p className="font-semibold">{title}</p>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">{desc}</p>
      </CardContent>
    </Card>
  )
}
export function AnalyticsView({
  data,
  module,
  onModule,
  teamScoped,
}: {
  data: Analytics
  module?: string
  onModule: (key: string) => void
  teamScoped: boolean
}) {
  const { t, language } = useAuthLanguage()
  const fmt = new Intl.NumberFormat(language === 'id' ? 'id-ID' : 'en-GB', {
    maximumFractionDigits: 1,
  })
  const number = (v: number | null) => (v === null ? '—' : fmt.format(v))
  const ms = (v: number | null) => (v === null ? '—' : fmt.format(v) + ' ms')
  const percent = (v: number | null) => (v === null ? '—' : fmt.format(v) + '%')
  const s = data.summary
  const trend = dailyTrend({ from: data.from, to: data.to }, data.trend)
  const metrics = [
    {
      title: t('Active accounts', 'Akun aktif'),
      value: number(s.active_accounts),
      description:
        s.active_accounts === null
          ? t(
              'Unavailable or cohort suppressed',
              'Tidak tersedia atau kohor disembunyikan',
            )
          : t('Distinct aggregate', 'Agregat akun unik'),
    },
    {
      title: t('p95 latency', 'Latensi p95'),
      value: ms(s.p95_ms),
      description: t('Eligible requests', 'Permintaan yang memenuhi syarat'),
    },
    {
      title: t('Error rate', 'Rasio galat'),
      value: percent(s.error_rate),
      description: t(
        '5xx / eligible requests',
        '5xx / permintaan yang memenuhi syarat',
      ),
    },
  ]
  const hasData =
    data.collection_status === 'collecting' &&
    (s.actions !== null ||
      s.active_accounts !== null ||
      s.p95_ms !== null ||
      s.error_rate !== null ||
      data.trend.length > 0)
  if (!hasData)
    return (
      <div className="space-y-4">
        <AnalyticsEmpty status={data.collection_status} />
        {!teamScoped && data.health.length > 0 && <Health data={data} />}
      </div>
    )
  return (
    <div className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-3 lg:grid-cols-3">
        <div className="order-1 grid min-w-0 grid-cols-2 gap-2 lg:order-2 lg:grid-cols-1 lg:gap-3">
          {metrics.map((m, i) => (
            <Card
              key={m.title}
              className={
                i === 2
                  ? 'col-span-2 min-w-0 gap-0 py-0 lg:col-span-1'
                  : 'min-w-0 gap-0 py-0'
              }
            >
              <CardContent className="flex h-full min-h-20 min-w-0 flex-col justify-center gap-1 p-3">
                <div className="flex flex-wrap items-start justify-between gap-1">
                  <p className="text-xs font-medium">{m.title}</p>
                  <p className="break-words text-xl font-semibold tracking-tight tabular-nums">
                    {m.value}
                  </p>
                </div>
                <p className="break-words text-xs text-muted-foreground">
                  {m.description}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="order-2 min-w-0 gap-0 py-0 lg:order-1 lg:col-span-2">
          <CardHeader className="gap-1 p-4">
            <CardTitle>
              {module
                ? t('Module action trend', 'Tren tindakan modul')
                : t('Activity volume', 'Volume aktivitas')}
            </CardTitle>
            <CardDescription>
              {t('Daily completed operations', 'Operasi selesai harian')} ·{' '}
              {dateLabel(data.from, language)} – {dateLabel(data.to, language)}
            </CardDescription>
            <p className="text-3xl font-semibold tracking-tight tabular-nums">
              {number(s.actions)}
            </p>
            <CardDescription>
              {t('Total in selected period', 'Total dalam periode terpilih')}
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 px-3 pb-3">
            {trend.some((d) => d.actions !== null) ? (
              <>
                <ChartContainer
                  config={{
                    actions: {
                      label: t('Completed operations', 'Operasi selesai'),
                      color: 'var(--chart-1)',
                    },
                  }}
                  className="h-44 w-full min-w-0 aspect-auto sm:h-48"
                  aria-label={t(
                    'Daily completed operations chart',
                    'Grafik operasi selesai harian',
                  )}
                >
                  <AreaChart
                    accessibilityLayer
                    data={trend}
                    margin={{ left: 0, right: 8, bottom: 3, top: 4 }}
                  >
                    <CartesianGrid vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      minTickGap={28}
                      tickFormatter={(d) => dateLabel(String(d), language)}
                    />
                    <YAxis
                      width={42}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                    />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          labelFormatter={(d) => dateLabel(String(d), language)}
                        />
                      }
                    />
                    <Area
                      type="linear"
                      dataKey="actions"
                      stroke="var(--color-actions)"
                      strokeWidth={2}
                      fill="var(--color-actions)"
                      fillOpacity={0.1}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ChartContainer>
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      className="min-h-11 text-xs text-muted-foreground"
                    >
                      <Activity aria-hidden className="size-4" />
                      {t('View chart data', 'Lihat data grafik')}
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <dl className="max-h-52 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
                      {trend.map((d) => (
                        <div
                          className="flex items-center justify-between gap-2 border-b pb-1 last:border-b-0"
                          key={d.date}
                        >
                          <dt>{dateLabel(d.date, language)}</dt>
                          <dd className="tabular-nums">{number(d.actions)}</dd>
                        </div>
                      ))}
                    </dl>
                  </CollapsibleContent>
                </Collapsible>
              </>
            ) : (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {t(
                  'No recorded trend samples.',
                  'Belum ada sampel tren tercatat.',
                )}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      {module ? (
        <div className="grid min-w-0 gap-3 lg:grid-cols-2">
          <Card className="gap-0 py-0">
            <CardHeader className="p-4">
              <CardTitle>
                {t('Operation breakdown', 'Rincian operasi')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Completed actions in this module',
                  'Tindakan selesai dalam modul ini',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-0">
              {data.operation_breakdown.length ? (
                data.operation_breakdown.map((x) => (
                  <div key={x.key} className="space-y-1">
                    <div className="flex min-w-0 justify-between gap-2 text-sm">
                      <span className="break-words font-medium">{x.label}</span>
                      <span className="shrink-0 text-xs tabular-nums">
                        {number(x.actions)} · {percent(x.share)}
                      </span>
                    </div>
                    <Bar share={x.share} />
                  </div>
                ))
              ) : (
                <NoSamples />
              )}
            </CardContent>
          </Card>
          <Card className="gap-0 py-0">
            <CardHeader className="p-4">
              <CardTitle>
                {t('Request categories', 'Kategori permintaan')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Registered route templates, not raw URLs.',
                  'Templat rute terdaftar, bukan URL mentah.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 p-4 pt-0">
              {data.request_categories.length ? (
                data.request_categories.map((x) => (
                  <div
                    key={x.key}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-b-0"
                  >
                    <p className="min-w-0 break-all text-sm font-medium">
                      {x.label}
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      p95 {ms(x.p95_ms)} · {percent(x.error_rate)} 5xx
                    </p>
                  </div>
                ))
              ) : (
                <NoSamples />
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div
          className={
            teamScoped
              ? 'grid min-w-0 gap-3'
              : 'grid min-w-0 gap-3 lg:grid-cols-3'
          }
        >
          <Card
            className={
              teamScoped
                ? 'min-w-0 gap-0 py-0'
                : 'min-w-0 gap-0 py-0 lg:col-span-2'
            }
          >
            <CardHeader className="p-4">
              <CardTitle>
                {t('Module comparison', 'Perbandingan modul')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Actions · share of total · p95 / errors',
                  'Tindakan · bagian total · p95 / galat',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              {data.modules.length ? (
                [...data.modules]
                  .sort((a, b) => (b.actions ?? -1) - (a.actions ?? -1))
                  .map((x) => (
                    <button
                      key={x.key}
                      type="button"
                      className="grid min-h-11 w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 border-b py-2 text-left last:border-b-0 hover:bg-muted/30 sm:grid-cols-[minmax(6rem,1fr)_minmax(5rem,2fr)_auto_auto_auto]"
                      onClick={() => onModule(x.key)}
                    >
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium">
                          {x.label}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {number(x.actions)} · {percent(x.share)}
                        </span>
                      </span>
                      <span className="col-start-1 row-start-2 sm:col-start-auto sm:row-start-auto">
                        <Bar share={x.share} />
                      </span>
                      <span className="whitespace-nowrap text-xs tabular-nums">
                        {ms(x.p95_ms)}
                      </span>
                      <span className="whitespace-nowrap text-xs tabular-nums">
                        {percent(x.error_rate)}
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="hidden size-4 shrink-0 text-muted-foreground sm:block"
                      />
                    </button>
                  ))
              ) : (
                <NoSamples />
              )}
            </CardContent>
          </Card>
          {!teamScoped && <Health data={data} />}
        </div>
      )}
      <p className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="size-4 shrink-0" aria-hidden />
        {t(
          'Aggregate measurements only. Small cohorts and unavailable measurements are withheld.',
          'Hanya pengukuran agregat. Kohor kecil dan pengukuran yang tidak tersedia disembunyikan.',
        )}
      </p>
    </div>
  )
}
function Bar({ share }: { share: number | null }) {
  return (
    <span className="block h-2 w-full rounded-full bg-muted" aria-hidden>
      <span
        className="block h-2 rounded-full bg-[var(--chart-1)]"
        style={{ width: (share ?? 0) + '%' }}
      />
    </span>
  )
}
function NoSamples() {
  const { t } = useAuthLanguage()
  return (
    <p className="py-5 text-center text-xs text-muted-foreground">
      {t('No verified samples available.', 'Belum ada sampel terverifikasi.')}
    </p>
  )
}
function Health({ data }: { data: Analytics }) {
  const { t, language } = useAuthLanguage()
  return (
    <Card className="min-w-0 gap-0 py-0">
      <CardHeader className="p-4">
        <CardTitle>{t('Service health', 'Kesehatan layanan')}</CardTitle>
        <CardDescription>
          {t('Latest verified probe', 'Probe terverifikasi terakhir')}
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        {data.health.length ? (
          data.health.map((h) => {
            const status =
              h.status === 'healthy'
                ? t('Healthy', 'Sehat')
                : h.status === 'available'
                  ? t('Available', 'Tersedia')
                  : h.status === 'degraded'
                    ? t('Degraded', 'Terganggu')
                    : h.status === 'not_configured'
                      ? t('Not configured', 'Belum dikonfigurasi')
                      : t('Unavailable', 'Tidak tersedia')
            return (
              <div
                key={h.service}
                className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b py-2 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{h.service}</p>
                  {h.checked_at && (
                    <p className="text-xs text-muted-foreground">
                      {operationDateTime(h.checked_at, data.timezone, language)}
                    </p>
                  )}
                </div>
                <Badge
                  variant="outline"
                  className={
                    h.status === 'healthy' || h.status === 'available'
                      ? 'border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
                      : h.status === 'degraded'
                        ? 'border-amber-500/40 text-amber-700 dark:text-amber-300'
                        : 'text-muted-foreground'
                  }
                >
                  {status}
                </Badge>
              </div>
            )
          })
        ) : (
          <NoSamples />
        )}
      </CardContent>
    </Card>
  )
}
