import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet'
import { useAuthLanguage, AuthError } from '@/features/auth'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useEffect, type ReactNode } from 'react'
import {
  getLogDetail,
  operationsKey,
  type OperationsScope,
  type Projection,
  type LogRow,
} from '../api/operations-client'
import {
  operationDateTime,
  outcomeLabel,
  displayActor,
} from '../operations-format'
function Disclosure({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <Collapsible className="group rounded-lg border">
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          className="min-h-11 w-full justify-between whitespace-normal px-3 text-left"
          type="button"
        >
          {title}
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 transition-transform group-data-open:rotate-90"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t p-3">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}
export function LogDetail({
  accountId,
  scope,
  kind,
  row,
  timezone,
  onClose,
}: {
  accountId: string
  scope: OperationsScope
  kind: Projection
  row: LogRow
  timezone: string
  onClose: () => void
}) {
  const { t, language } = useAuthLanguage()
  const q = useQuery({
    queryKey: [...operationsKey(accountId, scope), kind, 'detail', row.id],
    queryFn: ({ signal }) => getLogDetail(scope, kind, row, signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const denied = accessDenied(q.error)
  useEffect(() => {
    if (denied) onClose()
  }, [denied, onClose])
  if (denied) return null
  const event = q.isSuccess && !q.isFetching ? q.data : null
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
        className="flex w-full max-w-full flex-col gap-0 p-0 sm:max-w-[520px]"
      >
        <SheetHeader className="border-b p-5 pr-14">
          <SheetTitle className="break-words">
            {event?.action_label ?? t('Event details', 'Detail peristiwa')}
          </SheetTitle>
          <SheetDescription>
            {kind === 'audit'
              ? t('Audit event', 'Peristiwa audit')
              : t('Activity event', 'Peristiwa aktivitas')}
            {event && ' · ' + event.module}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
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
              className="space-y-3"
            >
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {[
                  [t('Actor', 'Pelaku'), displayActor(event, t)],
                  [
                    t('Occurred at', 'Terjadi pada') + ' (' + timezone + ')',
                    operationDateTime(event.time, timezone, language),
                  ],
                  [t('Target', 'Target'), event.target.label ?? '—'],
                  [t('Scope', 'Cakupan'), event.scope.label],
                  ...(kind === 'activity'
                    ? [[t('Outcome', 'Hasil'), outcomeLabel(event.outcome, t)]]
                    : []),
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="break-words text-xs text-muted-foreground">
                      {label}
                    </dt>
                    <dd className="mt-1 break-words font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              {kind === 'audit' && event.details_available && (
                <>
                  <Disclosure title={t('Changes', 'Perubahan')}>
                    {event.changes.length ? (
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
                </>
              )}
              {kind === 'audit' && !event.details_available && (
                <p className="text-sm text-muted-foreground">
                  {t(
                    'Detailed changes are not available for this event.',
                    'Detail perubahan tidak tersedia untuk peristiwa ini.',
                  )}
                </p>
              )}
            </>
          )}
        </div>
        <SheetFooter className="border-t p-4">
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
