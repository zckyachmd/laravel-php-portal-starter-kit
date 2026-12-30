import { useAuthLanguage } from '@/features/auth'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type {
  LogFilters,
  LogSummary,
  Outcome,
  Projection,
} from '../api/operations-client'
import { outcomeLabel } from '../operations-format'
import { logOutcomes } from '../logs-route-state'
import { outcomeTone } from './log-outcome-tone'

export function LogOverview({
  kind,
  summary,
  filters,
  canTeam,
  pending,
  fixedScope = false,
  onFilter,
}: {
  kind: Projection
  summary: LogSummary | null
  filters: LogFilters
  canTeam: boolean
  pending: boolean
  fixedScope?: boolean
  onFilter: (values: Partial<LogFilters>) => void
}) {
  const { t, language } = useAuthLanguage()
  const title =
    kind === 'activity'
      ? t('Activity overview', 'Ringkasan aktivitas')
      : t('Audit overview', 'Ringkasan audit')
  const count = new Intl.NumberFormat(language === 'id' ? 'id-ID' : 'en-GB')
  const active =
    kind === 'activity'
      ? (filters.outcome ?? 'total')
      : filters.scope === 'all'
        ? 'total'
        : filters.scope
  const items = [
    {
      id: 'total',
      label:
        kind === 'activity'
          ? t('Activity events', 'Peristiwa aktivitas')
          : t('Audit events', 'Peristiwa audit'),
      count: summary?.total ?? null,
      tone: undefined,
    },
    ...(kind === 'activity'
      ? logOutcomes.map((id) => ({
          id,
          label: outcomeLabel(id, t),
          count: summary?.outcomes?.[id] ?? null,
          tone: outcomeTone(id),
        }))
      : [
          {
            id: 'app',
            label: t('Application scope', 'Cakupan aplikasi'),
            count: summary?.scopes?.app ?? null,
            tone: undefined,
          },
          ...(canTeam
            ? [
                {
                  id: 'team',
                  label: t('Team scope', 'Cakupan tim'),
                  count: summary?.scopes?.team ?? null,
                  tone: undefined,
                },
              ]
            : []),
        ]),
  ]
  return (
    <section
      className="min-w-0 space-y-2"
      aria-label={title}
      aria-busy={pending}
    >
      <h2 className="text-sm font-semibold">{title}</h2>
      <div
        className={cn(
          'grid grid-cols-2 gap-2',
          kind === 'activity'
            ? 'lg:grid-cols-5'
            : canTeam
              ? 'sm:grid-cols-3'
              : 'sm:grid-cols-2',
        )}
      >
        {items.map((item) => {
          const selected = active === item.id
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              disabled={fixedScope}
              data-log-stat={item.id}
              className={cn(
                'flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2 lg:min-h-20 lg:flex-col lg:items-start lg:justify-center',
                kind === 'audit' &&
                  'sm:min-h-20 sm:flex-col sm:items-start sm:justify-center',
                item.id === 'total' && 'col-span-2 bg-muted/35 lg:col-span-1',
                kind === 'audit' && item.id === 'total' && 'sm:col-span-1',
                kind === 'audit' &&
                  !canTeam &&
                  item.id === 'app' &&
                  'max-sm:col-span-2',
                selected && item.id === 'total' && 'bg-muted/65',
                selected &&
                  item.id !== 'total' &&
                  'border-sidebar-primary/80 bg-sidebar-primary/8 ring-1 ring-inset ring-sidebar-primary/50',
                !selected && !fixedScope && 'hover:bg-muted/40',
              )}
              onClick={() => {
                if (kind === 'activity')
                  onFilter({
                    outcome:
                      selected || item.id === 'total'
                        ? undefined
                        : (item.id as Outcome),
                  })
                else
                  onFilter({
                    scope: selected || item.id === 'total' ? 'all' : item.id,
                  })
              }}
            >
              <span className="flex min-w-0 items-center gap-1.5 break-words text-xs font-medium text-muted-foreground">
                {item.tone && (
                  <span
                    aria-hidden
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      item.tone.dot,
                    )}
                  />
                )}
                {item.label}
              </span>
              <span
                className={cn(
                  'shrink-0 text-xl font-semibold tabular-nums leading-6',
                  item.tone?.text,
                )}
              >
                {item.count === null ? (
                  pending ? (
                    <Skeleton className="h-6 w-9" />
                  ) : (
                    '—'
                  )
                ) : (
                  count.format(item.count)
                )}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
