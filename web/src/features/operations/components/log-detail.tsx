import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { LogOutcome } from './log-outcome'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CollapsibleCard } from '@/components/shared/collapsible-card'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet'
import { useAuthLanguage, useSessionIdentity, AuthError } from '@/features/auth'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useEffect, type ReactNode, type MouseEvent } from 'react'
import {
  getLogDetail,
  operationsKey,
  type OperationsScope,
  type Projection,
  type LogRow,
  type EntityDestination,
} from '../api/operations-client'
import {
  operationDateTime,
  displayActor,
  operationModuleLabel,
  operationEventSummary,
} from '../operations-format'
function Disclosure({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <CollapsibleCard title={title} contentClassName="border-t p-3">
      {children}
    </CollapsibleCard>
  )
}
function EntityName({
  label,
  destination,
  onClose,
}: {
  label: string
  destination: EntityDestination | null
  onClose: () => void
}) {
  const session = useSessionIdentity()
  const className =
    'inline-flex min-h-11 items-start break-words text-primary underline underline-offset-3 sm:min-h-0'
  const click = (event: MouseEvent) => {
    if (
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      event.button === 0
    )
      onClose()
  }
  if (!destination) return <span>{label}</span>
  if (
    destination.kind === 'user' &&
    session.capabilities.includes('users.view')
  )
    return (
      <Link
        className={className}
        to="/users"
        search={{ user: destination.user_id }}
        onClick={click}
      >
        {label}
      </Link>
    )
  if (destination.kind === 'team_member') {
    if (
      destination.context === 'app' &&
      session.capabilities.includes('teams.view')
    )
      return (
        <Link
          className={className}
          to="/teams/$teamId"
          params={{ teamId: destination.team_id }}
          search={{ tab: 'members', member: destination.membership_id }}
          onClick={click}
        >
          {label}
        </Link>
      )
    if (destination.context === 'workspace')
      return (
        <Link
          className={className}
          to="/workspace/$teamId"
          params={{ teamId: destination.team_id }}
          search={{ tab: 'members', member: destination.membership_id }}
          onClick={click}
        >
          {label}
        </Link>
      )
    return <span>{label}</span>
  }
  if (destination.kind === 'team') {
    if (
      destination.context === 'app' &&
      session.capabilities.includes('teams.view')
    )
      return (
        <Link
          className={className}
          to="/teams/$teamId"
          params={{ teamId: destination.team_id }}
          onClick={click}
        >
          {label}
        </Link>
      )
    if (destination.context === 'workspace')
      return (
        <Link
          className={className}
          to="/workspace/$teamId"
          params={{ teamId: destination.team_id }}
          onClick={click}
        >
          {label}
        </Link>
      )
  }
  return <span>{label}</span>
}

export function LogDetail({
  accountId,
  scope,
  kind,
  row,
  timezone,
  onClose,
  onReturnFocus,
}: {
  accountId: string
  scope: OperationsScope
  kind: Projection
  row: LogRow
  timezone: string
  onClose: () => void
  onReturnFocus?: () => void
}) {
  const { t, language } = useAuthLanguage()
  const q = useQuery({
    queryKey: [...operationsKey(accountId, scope), kind, 'detail', row.id],
    queryFn: ({ signal }) => getLogDetail(scope, kind, row, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const denied = accessDenied(q.error)
  useEffect(() => {
    if (denied) onClose()
  }, [denied, onClose])
  if (denied) return null
  const event = q.isSuccess && q.isFetchedAfterMount ? q.data : null
  const fresh = !q.isFetching
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent
        side="right"
        presentation="inspector"
        showCloseButton
        onCloseAutoFocus={
          onReturnFocus
            ? (event) => {
                event.preventDefault()
                onReturnFocus()
              }
            : undefined
        }
        className="flex w-full max-w-full flex-col gap-0 p-0 sm:max-w-[520px]"
      >
        <SheetHeader className="border-b p-5 pr-14">
          <SheetTitle className="break-words text-lg font-semibold">
            {event?.action_label ?? t('Event details', 'Detail peristiwa')}
          </SheetTitle>
          <SheetDescription>
            {kind === 'audit'
              ? t('Audit event', 'Peristiwa audit')
              : t('Activity event', 'Peristiwa aktivitas')}
            {event && ' · ' + operationModuleLabel(event.module, t)}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-5">
          {q.isError ? (
            <div className="space-y-3">
              <AuthError error={q.error} />
              <Button variant="outline" onClick={() => void q.refetch()}>
                {t('Retry', 'Coba lagi')}
              </Button>
            </div>
          ) : !event ? (
            <div
              role="status"
              aria-label={t('Loading event', 'Memuat peristiwa')}
              aria-busy="true"
              className="space-y-3"
            >
              <div className="space-y-6" aria-hidden="true">
                <div className="space-y-3 rounded-lg border bg-muted/25 p-3 sm:p-4">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <Skeleton className="h-4 w-36 max-w-full" />
                    {kind === 'activity' && (
                      <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
                    )}
                  </div>
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
                <div className="space-y-3">
                  <Skeleton className="h-4 w-32" />
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                    {Array.from({ length: 6 }, (_, i) => (
                      <div key={i} className="min-w-0 space-y-1">
                        <Skeleton className="h-3 w-20 max-w-full" />
                        <Skeleton className="h-4 w-28 max-w-full" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <section className="space-y-3 rounded-lg border bg-muted/25 p-3 sm:p-4">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <h3 className="min-w-0 break-words text-sm font-semibold">
                    {operationModuleLabel(event.module, t)}
                    {!scope && ' · ' + event.scope.label}
                  </h3>
                  {kind === 'activity' && event.outcome && (
                    <LogOutcome outcome={event.outcome} />
                  )}
                </div>
                <p className="break-words text-sm text-foreground">
                  {operationEventSummary(event, t)}
                </p>
                {q.isFetching && (
                  <p role="status" className="text-xs text-muted-foreground">
                    {t('Checking event…', 'Memeriksa peristiwa…')}
                  </p>
                )}
              </section>
              <section className="space-y-3">
                <h3 className="text-sm font-semibold">
                  {t('Event details', 'Detail peristiwa')}
                </h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      {t('Actor', 'Pelaku')}
                    </dt>
                    <dd className="mt-1 break-words font-medium">
                      <EntityName
                        label={displayActor(event, t)}
                        destination={fresh ? event.actor_destination : null}
                        onClose={onClose}
                      />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      {t('Target', 'Target')}
                    </dt>
                    <dd className="mt-1 break-words font-medium">
                      <EntityName
                        label={event.target.label || '—'}
                        destination={fresh ? event.target_destination : null}
                        onClose={onClose}
                      />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      {t('Module', 'Modul')}
                    </dt>
                    <dd className="mt-1 break-words font-medium">
                      {operationModuleLabel(event.module, t)}
                    </dd>
                  </div>
                  {!scope && (
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">
                        {t('Scope', 'Cakupan')}
                      </dt>
                      <dd className="mt-1 break-words font-medium">
                        {event.scope.label}
                      </dd>
                    </div>
                  )}
                  <div className="col-span-2 min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      {t('Occurred at', 'Terjadi pada')} · {timezone}
                    </dt>
                    <dd className="mt-1 break-words font-medium">
                      {operationDateTime(event.time, timezone, language)}
                    </dd>
                  </div>
                </dl>
              </section>
              {kind === 'audit' && (
                <div className="space-y-2">
                  <Disclosure title={t('Changes', 'Perubahan')}>
                    {event.details_available && event.changes.length ? (
                      <div className="space-y-2">
                        {event.changes.map((change, index) => (
                          <section
                            key={change.field + index}
                            className="overflow-hidden rounded-md border"
                          >
                            <h4 className="break-words bg-muted/50 p-2 text-sm font-medium">
                              {change.field}
                            </h4>
                            <dl className="text-xs">
                              <div className="grid grid-cols-[4rem_1fr] gap-2 bg-destructive/10 p-2">
                                <dt>{t('Before', 'Sebelum')}</dt>
                                <dd className="break-all">
                                  {change.before ?? '—'}
                                </dd>
                              </div>
                              <div className="grid grid-cols-[4rem_1fr] gap-2 bg-emerald-600/10 p-2">
                                <dt>{t('After', 'Sesudah')}</dt>
                                <dd className="break-all">
                                  {change.after ?? '—'}
                                </dd>
                              </div>
                            </dl>
                          </section>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t(
                          'No safe field changes were recorded.',
                          'Tidak ada perubahan bidang aman yang tercatat.',
                        )}
                      </p>
                    )}
                  </Disclosure>
                  <Disclosure title={t('References', 'Referensi')}>
                    {event.references ? (
                      <dl className="space-y-2 rounded-md bg-muted/50 p-3 text-xs">
                        <div>
                          <dt className="text-muted-foreground">
                            {t('Event ID', 'ID peristiwa')}
                          </dt>
                          <dd className="break-all font-mono">
                            {event.references.event_id}
                          </dd>
                        </div>
                        {event.references.version !== null && (
                          <div>
                            <dt>{t('Revision', 'Revisi')}</dt>
                            <dd>{event.references.version}</dd>
                          </div>
                        )}
                      </dl>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t(
                          'No references available.',
                          'Referensi tidak tersedia.',
                        )}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t(
                        'References do not contain payloads or credentials.',
                        'Referensi tidak memuat payload atau kredensial.',
                      )}
                    </p>
                  </Disclosure>
                </div>
              )}
            </>
          )}
        </div>
        <SheetFooter className="border-t p-4 sm:flex-row sm:justify-end">
          <Button
            className="min-h-11 w-full sm:w-auto"
            variant="outline"
            onClick={onClose}
          >
            {t('Close', 'Tutup')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
