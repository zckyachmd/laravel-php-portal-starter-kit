import { DataTable, type DataColumn } from '@/components/shared/data-table'
import {
  Card,
  CardContent,
  CardSectionHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { ExportMenu } from '@/components/shared/export-menu'
import { advertisedExportFormats } from '@/services/api/export-file'
import { useExportFeedback } from '@/features/account/components/export-feedback-context'
import { Button } from '@/components/ui/button'
import type {
  AnnouncementReaderReceiptPage,
  AnnouncementReaderReceiptRow,
} from '../api/announcement-client'
import type { AnnouncementView } from '../announcement-state'

type DisplayReader = AnnouncementReaderReceiptRow & { key: string }
export function AnnouncementReadersPanel({
  view,
  page,
  pageSize,
  onPageChange,
  onRetry,
  formatDate,
  exportContext,
}: {
  view: AnnouncementView<AnnouncementReaderReceiptPage>
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onRetry: () => void
  formatDate: (value: string) => string
  exportContext?: { announcementId: string; teamId?: string }
}) {
  const { t, language } = useAuthLanguage()
  const session = useSessionIdentity()
  const formats = advertisedExportFormats(session.export_formats)
  const feedback = useExportFeedback()
  const accountId = session.user?.id
  const total = view.kind === 'ready' ? view.data.total : null
  const rows =
    view.kind === 'ready'
      ? view.data.data.map((row, index) => ({
          ...row,
          key: page + ':' + index,
        }))
      : []
  const identity = (r: DisplayReader) => (
    <div className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold"
      >
        {(r.name || t('Unavailable', 'Tidak tersedia'))
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((name) => Array.from(name)[0] ?? '')
          .join('')
          .toLocaleUpperCase()}
      </span>
      <span className="min-w-0 break-words font-medium">
        {r.name || t('Unavailable', 'Tidak tersedia')}
      </span>
    </div>
  )
  const firstOpened = (r: DisplayReader) => (
    <time dateTime={r.first_read_at} className="text-xs text-muted-foreground">
      {formatDate(r.first_read_at)}
    </time>
  )
  const columns: DataColumn<DisplayReader>[] = [
    {
      id: 'name',
      label: t('Member', 'Anggota'),
      required: true,
      skeleton: 'title',
      cell: identity,
    },
    {
      id: 'first_read_at',
      label: t('First opened', 'Pertama dibuka'),
      cell: firstOpened,
    },
  ]
  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h3 className="font-semibold">{t('Readers', 'Pembaca')}</h3>
          <p className="text-xs text-muted-foreground">
            {t(
              'First recorded opens by eligible readers.',
              'Pembukaan pertama yang tercatat oleh pembaca yang berhak.',
            )}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {total !== null && (
            <span className="text-xs text-muted-foreground">
              {total} {t('readers', 'pembaca')}
            </span>
          )}
          {exportContext && accountId && feedback?.available && (
            <div className="w-full sm:w-auto">
              <ExportMenu
                filterCount={1}
                rowCount={total}
                maxRows={2000}
                overLimitDescription={t(
                  'This announcement exceeds the export limit.',
                  'Jumlah pembaca pengumuman ini melebihi batas ekspor.',
                )}
                pending={feedback.requesting}
                formats={formats}
                locale={language}
                onRequest={(format) => {
                  if (
                    !formats.includes(format) ||
                    total === null ||
                    total < 1 ||
                    total > 2000
                  )
                    return
                  void feedback.request({ accountId, ...exportContext, format })
                }}
              />
            </div>
          )}
        </div>
      </div>
      {view.kind === 'unavailable' ? (
        <Card className="gap-0 py-0">
          <CardSectionHeader>
            <CardTitle>
              {t('Readers unavailable', 'Pembaca tidak tersedia')}
            </CardTitle>
          </CardSectionHeader>
          <CardContent className="p-4 text-xs text-muted-foreground">
            {t(
              'This information is not available in your current access.',
              'Informasi ini tidak tersedia untuk akses saat ini.',
            )}
          </CardContent>
        </Card>
      ) : view.kind === 'error' ? (
        <div role="alert" className="space-y-2 rounded-lg border p-4 text-sm">
          <p>{t('Could not load readers.', 'Gagal memuat pembaca.')}</p>
          <Button variant="outline" onClick={onRetry}>
            {t('Retry', 'Coba lagi')}
          </Button>
        </div>
      ) : (
        <DataTable
          rows={rows}
          rowId={(r) => r.key}
          columns={columns}
          hiddenColumns={[]}
          locale={language}
          loading={view.kind === 'loading'}
          navigation={{
            mode: 'pagination',
            page,
            pageSize,
            total: view.kind === 'ready' ? view.data.total : 0,
            onPageChange,
          }}
          compactMobile={{
            identity,
            summary: firstOpened,
            sortLabel: t('Sort', 'Urutkan'),
            ascendingLabel: t('Ascending', 'Menaik'),
            descendingLabel: t('Descending', 'Menurun'),
          }}
          emptyTitle={t('No recorded readers', 'Belum ada pembaca tercatat')}
          emptyDescription={t(
            'Readers appear after opening the announcement.',
            'Pembaca muncul setelah membuka pengumuman.',
          )}
        />
      )}
    </div>
  )
}
