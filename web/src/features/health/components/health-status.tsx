import { useHealth } from '../api/use-health'
import { Link } from '@tanstack/react-router'
import { version } from '../../../../package.json'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export function HealthStatus({
  translate,
}: { translate?: (en: string, id: string) => string } = {}) {
  const t = translate ?? ((en: string) => en)
  const health = useHealth()
  const state = health.isPending
    ? 'checking'
    : health.isError
      ? 'unavailable'
      : 'available'
  return (
    <span
      role="status"
      className="inline-flex items-center gap-2 text-xs text-muted-foreground"
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-2 rounded-full',
          state === 'available'
            ? 'bg-success'
            : state === 'checking'
              ? 'bg-warning'
              : 'bg-destructive',
        )}
      />
      {state === 'available'
        ? t('API online', 'API aktif')
        : state === 'checking'
          ? t('Checking API', 'Memeriksa API')
          : t('API unavailable', 'API tidak tersedia')}
    </span>
  )
}

export function PortalReleaseHealth({
  translate,
}: { translate?: (en: string, id: string) => string } = {}) {
  const t = translate ?? ((en: string) => en)
  const health = useHealth(true)
  const available = health.isSuccess && health.fetchStatus !== 'paused'
  const label = health.isError
    ? t('API unavailable', 'API tidak tersedia')
    : available
      ? t('API reachable', 'API dapat diakses')
      : t('API status unknown', 'Status API belum diketahui')
  const release = 'v' + version.split('.').slice(0, 2).join('.')
  return (
    <div className="portal-release-health">
      <span title={version}>{release}</span>
      <span aria-hidden="true" className="portal-release-divider">
        |
      </span>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to="/health"
              className="portal-health-link"
              aria-label={label}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'portal-health-dot',
                  health.isError
                    ? 'bg-destructive'
                    : available
                      ? 'bg-success portal-health-online'
                      : 'bg-muted-foreground',
                )}
              />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="top">{label}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  )
}
