import { useHealth } from '../api/use-health'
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
