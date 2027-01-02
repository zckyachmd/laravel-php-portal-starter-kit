import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useIsMobile } from '@/hooks/use-mobile'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuthLanguage } from '@/features/auth'
import type { Analytics } from '../api/operations-client'
import {
  operationDateTime,
  operationHealthPresentation,
  operationHealthServiceLabel,
  orderedServiceHealth,
  serviceHealthSummary,
} from '../operations-format'

function ServiceHealthStatus({
  entry,
  timezone,
}: {
  entry: Analytics['health'][number]
  timezone: string
}) {
  const { t, language } = useAuthLanguage()
  const mobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const status = operationHealthPresentation(entry, t)
  const badge = (
    <Badge
      variant="outline"
      className={
        status.tone === 'success'
          ? 'border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
          : status.tone === 'warning'
            ? 'border-amber-500/40 text-amber-700 dark:text-amber-300'
            : 'text-muted-foreground'
      }
    >
      {status.label}
    </Badge>
  )
  if (!entry.checked_at || entry.status === 'not_configured') return badge
  const timestamp =
    status.checkedLabel +
    ' ' +
    operationDateTime(entry.checked_at, timezone, language) +
    ` (${timezone})`
  const trigger = (
    <Button
      type="button"
      variant="text"
      size="sm"
      className="h-11 min-w-0 px-0 sm:h-7"
      aria-label={
        operationHealthServiceLabel(entry.service, t) + ': ' + status.label
      }
      onClick={
        mobile
          ? undefined
          : (event) => {
              event.preventDefault()
              setOpen(true)
            }
      }
    >
      {badge}
    </Button>
  )
  return mobile ? (
    <Popover modal>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        role="tooltip"
        side="bottom"
        align="end"
        collisionPadding={12}
        className="w-auto max-w-[min(20rem,calc(100vw-2rem))] bg-foreground p-2.5 text-xs text-background"
      >
        {timestamp}
      </PopoverContent>
    </Popover>
  ) : (
    <TooltipProvider>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent side="bottom" collisionPadding={12}>
          {timestamp}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export function ServiceHealthCard({
  health,
  timezone,
}: {
  health: Analytics['health']
  timezone: string
}) {
  const { t } = useAuthLanguage()
  const { passed, total } = serviceHealthSummary(health)
  const countLabel = t(
    `${passed}/${total} checks passed`,
    `${passed}/${total} pemeriksaan berhasil`,
  )
  return (
    <Card className="min-w-0 gap-0 py-0" data-service-health>
      <CardHeader className="p-4">
        <CardTitle>{t('Service health', 'Kesehatan layanan')}</CardTitle>
        {total > 0 && (
          <CardAction className="self-center">
            <Badge
              data-service-health-summary
              variant="outline"
              className="text-muted-foreground tabular-nums"
              title={countLabel}
            >
              <span aria-hidden="true">
                {passed}/{total}
              </span>
              <span className="sr-only">{countLabel}</span>
            </Badge>
          </CardAction>
        )}
        <CardDescription className="col-start-1">
          {t(
            'Latest checks · Not end-to-end monitoring',
            'Pemeriksaan terakhir · Bukan pemantauan ujung ke ujung',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent
        data-service-health-scroll
        className="max-h-[min(20rem,50dvh)] overflow-y-auto overscroll-y-auto p-0 lg:max-h-[min(16rem,48dvh)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        role="region"
        aria-label={t('Service checks', 'Pemeriksaan layanan')}
        tabIndex={0}
      >
        {health.length ? (
          orderedServiceHealth(health).map((entry) => {
            const status = operationHealthPresentation(entry, t)
            return (
              <div
                key={entry.service}
                data-service-health-row
                className="grid min-h-16 min-w-0 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-2 gap-y-0.5 border-t px-4 py-1.5 sm:min-h-14"
              >
                <p className="min-w-0 text-sm font-medium break-words">
                  {operationHealthServiceLabel(entry.service, t)}
                </p>
                <ServiceHealthStatus entry={entry} timezone={timezone} />
                <p className="col-span-2 min-w-0 text-xs text-muted-foreground break-words">
                  {status.detail}
                </p>
              </div>
            )
          })
        ) : (
          <p className="py-5 text-center text-xs text-muted-foreground">
            {t(
              'No verified samples available.',
              'Belum ada sampel terverifikasi.',
            )}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
