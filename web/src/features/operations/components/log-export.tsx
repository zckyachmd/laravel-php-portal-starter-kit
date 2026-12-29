import { useState, useEffect } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { ExportMenu } from '@/components/shared/export-menu'
import { useAuthLanguage, AuthError } from '@/features/auth'
import {
  createLogExport,
  getLogExport,
  logExportDownload,
  operationsKey,
  type OperationsScope,
  type Projection,
  type LogFilters,
  type ExportJob,
  type ExportColumn,
} from '../api/operations-client'
export function LogExport({
  accountId,
  scope,
  kind,
  filters,
  total,
  disabled,
  columns,
}: {
  accountId: string
  scope: OperationsScope
  kind: Projection
  filters: LogFilters
  total: number | null
  disabled: boolean
  columns: ExportColumn[]
}) {
  const { t, language } = useAuthLanguage(),
    [open, setOpen] = useState(false),
    [request, setRequest] = useState<ExportJob | null>(null),
    [clock, setClock] = useState(() => Date.now())
  const mutation = useMutation({
    mutationFn: () => createLogExport(scope, kind, filters, columns),
    onSuccess: setRequest,
  })
  const job = useQuery({
    queryKey: [...operationsKey(accountId, scope), kind, 'export', request?.id],
    queryFn: ({ signal }) => getLogExport(scope, kind, request!.id, signal),
    enabled: open && !!request,
    retry: false,
    refetchInterval: (q) => (q.state.data?.state === 'queued' ? 1500 : false),
  })
  const current = job.data ?? request
  const expiry = current?.expires_at
  useEffect(() => {
    if (!open || !expiry) return
    // Expiry must hide the download even when the page has no other updates.
    const timer = window.setTimeout(
      () => setClock(Date.now()),
      Math.max(0, Date.parse(expiry) - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [open, expiry])
  const expired = !!expiry && Date.parse(expiry) <= clock
  const ready =
    !expired && job.isSuccess && job.data.state === 'ready' && !job.isFetching
  return (
    <>
      <ExportMenu
        formats={['csv']}
        locale={language}
        filterCount={
          Number(!!filters.search) +
          Number(!!filters.module) +
          Number(!!filters.action) +
          Number(!!filters.outcome) +
          Number(!!filters.scope && filters.scope !== 'all') +
          1
        }
        rowCount={total}
        maxRows={2000}
        pending={disabled || mutation.isPending}
        onRequest={() => {
          const now = Date.now()
          setClock(now)
          setOpen(true)
          if (
            current &&
            !job.isError &&
            current.state !== 'failed' &&
            Date.parse(current.expires_at) > now
          )
            return
          setRequest(null)
          mutation.reset()
          mutation.mutate()
        }}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="compact">
          <DialogHeader>
            <DialogTitle>{t('Export logs', 'Ekspor log')}</DialogTitle>
            <DialogDescription>
              {t(
                'Your export uses the selected filters and current authorization.',
                'Ekspor menggunakan filter dan otorisasi saat ini.',
              )}
            </DialogDescription>
          </DialogHeader>
          <div role="status" className="space-y-2">
            <AuthError error={expired ? null : (mutation.error ?? job.error)} />
            {expired ? (
              <p>
                {t(
                  'This export expired. Request a new export.',
                  'Ekspor ini kedaluwarsa. Minta ekspor baru.',
                )}
              </p>
            ) : mutation.isPending || current?.state === 'queued' ? (
              <p>
                {t(
                  'Export queued. Waiting for verified result.',
                  'Ekspor masuk antrean. Menunggu hasil terverifikasi.',
                )}
              </p>
            ) : current?.state === 'failed' ? (
              <p>
                {t(
                  'Export could not be completed.',
                  'Ekspor tidak dapat diselesaikan.',
                )}
              </p>
            ) : ready ? (
              <p>{t('Your private export is ready.', 'Ekspor privat siap.')}</p>
            ) : current?.state === 'ready' ? (
              <p>
                {t(
                  'Checking export availability.',
                  'Memeriksa ketersediaan ekspor.',
                )}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            {ready && current && (
              <Button asChild>
                <a href={logExportDownload(scope, kind, current.id)} download>
                  {t('Download CSV', 'Unduh CSV')}
                </a>
              </Button>
            )}
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('Close', 'Tutup')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
