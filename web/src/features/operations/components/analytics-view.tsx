import { useState } from 'react'
import { BarChart3, ChevronRight, Info } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { CollapsibleCard } from '@/components/shared/collapsible-card'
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
  const [open, setOpen] = useState(false)
  const [label, explanation] = {
    collecting: [
      t('Collecting', 'Mengumpulkan'),
      t(
        'Telemetry collection is enabled and samples exist for the selected scope and period. This does not indicate real-time activity or service health.',
        'Pengumpulan telemetri aktif dan ada sampel pada cakupan dan periode terpilih. Ini bukan indikator aktivitas real-time atau kesehatan layanan.',
      ),
    ],
    disabled: [
      t('Not collecting', 'Tidak mengumpulkan'),
      t(
        'Telemetry collection is disabled. Usage and performance metrics are not available.',
        'Pengumpulan telemetri nonaktif. Metrik penggunaan dan performa tidak tersedia.',
      ),
    ],
    no_samples: [
      t('No samples', 'Belum ada sampel'),
      t(
        'Telemetry collection is enabled, but no samples exist for the selected scope and period.',
        'Pengumpulan telemetri aktif, tetapi belum ada sampel pada cakupan dan periode terpilih.',
      ),
    ],
    unavailable: [
      t('Unavailable', 'Tidak tersedia'),
      t(
        'Telemetry is enabled, but verified measurements cannot currently be retrieved.',
        'Telemetri aktif, tetapi pengukuran terverifikasi saat ini tidak dapat diambil.',
      ),
    ],
  }[status]
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="text"
            size="sm"
            className="min-h-11 max-w-full px-0"
            onClick={(event) => {
              // Radix closes on activation by default. Tapping this explanatory
              // control must instead expose the same tooltip as keyboard focus.
              event.preventDefault()
              setOpen(true)
            }}
          >
            <Badge
              variant="outline"
              className={
                status === 'collecting'
                  ? 'border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
                  : 'text-muted-foreground'
              }
            >
              <span
                className={
                  status === 'collecting'
                    ? 'size-2 rounded-full bg-current portal-status-heartbeat'
                    : 'size-2 rounded-full bg-current'
                }
                aria-hidden
              />
              {label}
            </Badge>
          </Button>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          sideOffset={6}
          collisionPadding={12}
          className="max-w-[min(20rem,calc(100vw-24px))]"
        >
          {explanation}{' '}
          {t(
            'This view refreshes every minute while visible.',
            'Tampilan ini diperbarui setiap menit saat terlihat.',
          )}{' '}
          {t(
            'Authorized administrators can configure collection in Settings → Operations → Analytics.',
            'Administrator berwenang dapat mengatur pengumpulan di Pengaturan → Operasi → Analitik.',
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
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
            'Telemetry collection is disabled. Usage and latency are unavailable, not zero.',
            'Pengumpulan telemetri nonaktif. Penggunaan dan latensi belum tersedia, bukan nol.',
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
      <CardContent className="flex min-h-56 flex-col items-center justify-center px-6 py-8 text-center sm:min-h-64">
        <div className="mb-3 grid size-11 place-items-center rounded-xl border bg-muted/50 text-muted-foreground">
          <BarChart3 aria-hidden className="size-6" />
        </div>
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
      title: t('Completed operations', 'Operasi selesai'),
      value: number(s.actions),
      description: t(
        'Successful eligible requests',
        'Permintaan memenuhi syarat yang berhasil',
      ),
    },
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
      description: t(
        'Eligible request samples',
        'Sampel permintaan memenuhi syarat',
      ),
    },
    {
      title: t('Error rate', 'Rasio galat'),
      value: percent(s.error_rate),
      description:
        s.eligible_requests === null
          ? t('5xx / eligible requests', '5xx / permintaan memenuhi syarat')
          : t(
              '5xx / ' + number(s.eligible_requests) + ' eligible requests',
              '5xx / ' +
                number(s.eligible_requests) +
                ' permintaan memenuhi syarat',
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
        {!teamScoped && data.health.length > 0 && (
          <div className="lg:max-w-[66.667%]">
            <Health data={data} />
          </div>
        )}
      </div>
    )
  const comparison = [...data.modules].sort(
    (a, b) => (b.actions ?? -1) - (a.actions ?? -1),
  )
  const trendCard = (
    <Card className="min-w-0 gap-0 py-0">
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
              className="h-44 w-full min-w-0 aspect-auto sm:h-52"
              aria-label={t(
                'Daily completed operations chart',
                'Grafik operasi selesai harian',
              )}
            >
              <AreaChart
                accessibilityLayer
                data={trend}
                margin={{ left: 0, right: 12, bottom: 3, top: 4 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={24}
                  padding={{ left: 8, right: 12 }}
                  tickFormatter={(d) => dateLabel(String(d), language)}
                />
                <YAxis
                  width={40}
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
                  dot={{
                    r: 3,
                    fill: 'var(--color-actions)',
                    stroke: 'var(--card)',
                    strokeWidth: 1,
                  }}
                  fill="var(--color-actions)"
                  fillOpacity={0.16}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ChartContainer>
            <CollapsibleCard
              title={t('View chart data', 'Lihat data grafik')}
              unframed
              triggerClassName="border-t rounded-none text-xs text-muted-foreground"
            >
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
            </CollapsibleCard>
          </>
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {t('No recorded trend samples.', 'Belum ada sampel tren tercatat.')}
          </p>
        )}
      </CardContent>
    </Card>
  )
  return (
    <div className="min-w-0 space-y-4">
      <div
        className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4"
        aria-label={t('Analytics summary', 'Ringkasan analitik')}
      >
        {metrics.map((m) => (
          <Card key={m.title} className="min-w-0 gap-0 py-0">
            <CardContent className="flex min-h-24 min-w-0 flex-col justify-center gap-1 px-3 py-3 sm:p-4">
              <p className="break-words text-xs font-medium text-muted-foreground">
                {m.title}
              </p>
              <p className="break-words text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
                {m.value}
              </p>
              <p className="break-words text-xs text-muted-foreground">
                {m.description}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
      {module ? (
        <>
          {trendCard}
          <div className="grid min-w-0 gap-3 lg:grid-cols-2">
            <Card className="min-w-0 gap-0 py-0">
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
              <CardContent className="p-0">
                {data.operation_breakdown.length ? (
                  [...data.operation_breakdown]
                    .sort((a, b) => (b.actions ?? -1) - (a.actions ?? -1))
                    .map((x) => (
                      <div key={x.key} className="space-y-2 border-t px-4 py-3">
                        <div className="flex min-w-0 items-start justify-between gap-2 text-sm">
                          <span className="min-w-0 break-words font-medium">
                            {x.label}
                          </span>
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
            <Card className="min-w-0 gap-0 py-0">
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
              <CardContent className="p-0">
                {data.request_categories.length ? (
                  <Table
                    className="table-fixed"
                    aria-label={t('Request categories', 'Kategori permintaan')}
                  >
                    <TableHeader className="border-t bg-muted/40">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-[58%] px-3 text-xs text-muted-foreground sm:px-4">
                          {t('Category', 'Kategori')}
                        </TableHead>
                        <TableHead className="px-2 text-right text-xs text-muted-foreground">
                          p95
                        </TableHead>
                        <TableHead className="px-3 text-right text-xs text-muted-foreground sm:px-4">
                          5xx
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...data.request_categories]
                        .sort(
                          (a, b) => b.eligible_requests - a.eligible_requests,
                        )
                        .map((x) => (
                          <TableRow
                            key={x.key}
                            className="hover:bg-transparent"
                          >
                            <TableCell className="px-3 py-3 whitespace-normal sm:px-4">
                              <p className="break-words font-medium">
                                {x.label}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {number(x.eligible_requests)}{' '}
                                {t(
                                  'eligible requests',
                                  'permintaan memenuhi syarat',
                                )}
                              </p>
                            </TableCell>
                            <TableCell className="px-2 text-right text-xs whitespace-normal tabular-nums max-[359px]:px-1">
                              {ms(x.p95_ms)}
                            </TableCell>
                            <TableCell className="px-3 text-right text-xs whitespace-normal tabular-nums sm:px-4">
                              {percent(x.error_rate)}
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                ) : (
                  <NoSamples />
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-3">
          <div
            className={
              teamScoped ? 'min-w-0 lg:col-span-3' : 'min-w-0 lg:col-span-2'
            }
          >
            {trendCard}
          </div>
          {!teamScoped && (
            <div className="order-3 min-w-0 lg:order-2">
              <Health data={data} />
            </div>
          )}
          <Card className="order-2 min-w-0 gap-0 py-0 lg:order-3 lg:col-span-3">
            <CardHeader className="p-4">
              <CardTitle>
                {t('Module comparison', 'Perbandingan modul')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Select a module to explore its operations.',
                  'Pilih modul untuk melihat rincian operasinya.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {comparison.length ? (
                <Table
                  className="table-fixed"
                  aria-label={t('Module comparison', 'Perbandingan modul')}
                >
                  <TableHeader className="border-t bg-muted/40">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-[30%] px-2 text-xs text-muted-foreground sm:w-[26%] sm:px-4">
                        {t('Module', 'Modul')}
                      </TableHead>
                      <TableHead className="w-[32%] px-2 text-xs whitespace-normal text-muted-foreground sm:w-[34%]">
                        {t('Actions · share', 'Tindakan · porsi')}
                      </TableHead>
                      <TableHead className="px-2 text-right text-xs text-muted-foreground">
                        p95
                      </TableHead>
                      <TableHead className="px-2 text-right text-xs text-muted-foreground sm:px-4">
                        5xx
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {comparison.map((x) => {
                      const canOpen = data.filters.modules.some(
                        (m) => m.key === x.key,
                      )
                      return (
                        <TableRow
                          key={x.key}
                          className={
                            canOpen ? 'cursor-pointer' : 'hover:bg-transparent'
                          }
                          onClick={canOpen ? () => onModule(x.key) : undefined}
                        >
                          <TableCell className="px-2 py-1 whitespace-normal sm:px-4">
                            {canOpen ? (
                              <Button
                                variant="text"
                                className="h-auto min-h-11 w-full justify-start gap-1 px-0 text-left whitespace-normal max-[359px]:text-xs max-[359px]:gap-0.5"
                                onClick={(event) => {
                                  event.stopPropagation()
                                  onModule(x.key)
                                }}
                                aria-label={t(
                                  'View ' + x.label + ' analytics',
                                  'Lihat analitik ' + x.label,
                                )}
                              >
                                <span className="min-w-0 break-words">
                                  {x.label}
                                </span>
                                <ChevronRight
                                  className="size-3.5 shrink-0 text-muted-foreground max-[359px]:size-3"
                                  aria-hidden
                                />
                              </Button>
                            ) : (
                              <span className="break-words font-medium">
                                {x.label}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="px-2 py-3 whitespace-normal">
                            <div className="text-xs tabular-nums">
                              {number(x.actions)} · {percent(x.share)}
                            </div>
                            <div className="mt-1.5">
                              <Bar share={x.share} />
                            </div>
                          </TableCell>
                          <TableCell className="px-2 text-right text-xs whitespace-normal tabular-nums max-[359px]:px-1">
                            {ms(x.p95_ms)}
                          </TableCell>
                          <TableCell className="px-2 text-right text-xs whitespace-normal tabular-nums sm:px-4">
                            {percent(x.error_rate)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              ) : (
                <NoSamples />
              )}
            </CardContent>
          </Card>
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
  if (share === null) return null
  return (
    <span className="block h-2 w-full rounded-full bg-muted" aria-hidden>
      <span
        className="block h-2 rounded-full bg-[var(--chart-1)]"
        style={{ width: share + '%' }}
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
      <CardContent className="p-0">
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
                className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5"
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
