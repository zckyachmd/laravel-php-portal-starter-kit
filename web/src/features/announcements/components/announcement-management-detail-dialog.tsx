import { Pin, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardSectionHeader,
  CardTitle,
} from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AnnouncementDeliverySummaryCard } from './announcement-review'
import { AnnouncementReadersPanel } from './announcement-readers-panel'
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useIsMobile } from '@/hooks/use-mobile'
import { useAuthLanguage } from '@/features/auth'
import { Skeleton } from '@/components/ui/skeleton'
import type {
  AnnouncementManagementDetail,
  AnnouncementReaderReceiptPage,
} from '../api/announcement-client'
import type {
  AnnouncementDeliverySummary,
  AnnouncementView,
} from '../announcement-state'
import { AnnouncementStatusBadge } from './announcement-management'
import { AnnouncementMarkdown } from './announcement-markdown'

export type AnnouncementManagementDetailTab =
  'overview' | 'delivery' | 'readers'

export function AnnouncementManagementDetailDialog({
  view,
  deliveryView,
  readersView,
  readersTeamId,
  readersPage = 1,
  readersPageSize = 20,
  onReadersPage,
  onReadersRetry,
  activeTab = 'overview',
  onTabChange,
  formatDate,
  onClose,
  onCloseAutoFocus,
  onRetry,
}: {
  view: AnnouncementView<AnnouncementManagementDetail>
  deliveryView?: AnnouncementView<AnnouncementDeliverySummary>
  readersView?: AnnouncementView<AnnouncementReaderReceiptPage>
  readersTeamId?: string
  readersPage?: number
  readersPageSize?: number
  onReadersPage?: (page: number) => void
  onReadersRetry?: () => void
  activeTab?: AnnouncementManagementDetailTab
  onTabChange?: (value: AnnouncementManagementDetailTab) => void
  formatDate: (value: string) => string
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
  onRetry: () => void
}) {
  const { t } = useAuthLanguage()
  const mobile = useIsMobile()
  const detail = view.kind === 'ready' ? view.data : undefined
  const hasDelivery = detail?.capabilities.canViewDelivery === true
  const hasReaders = detail?.capabilities.canViewReaders === true
  const active =
    (activeTab === 'delivery' && !hasDelivery) ||
    (activeTab === 'readers' && !hasReaders)
      ? 'overview'
      : activeTab
  const timestamp = (value: string) => (
    <time dateTime={value}>{formatDate(value)}</time>
  )
  const fields = detail
    ? [
        [t('Audience', 'Audiens'), detail.audienceLabel],
        [t('Updated', 'Diperbarui'), timestamp(detail.updated_at)],
        ...(detail.scheduled_at
          ? [
              [
                t('Scheduled for', 'Dijadwalkan untuk'),
                timestamp(detail.scheduled_at),
              ],
            ]
          : []),
        ...(detail.scheduled_timezone
          ? [
              [
                t('Schedule timezone', 'Zona waktu jadwal'),
                detail.scheduled_timezone,
              ],
            ]
          : []),
        ...(detail.schedule_failure === 'review_required'
          ? [
              [
                t('Schedule status', 'Status jadwal'),
                t(
                  'Review required before scheduling again.',
                  'Perlu ditinjau sebelum dijadwalkan ulang.',
                ),
              ],
            ]
          : []),
        ...(detail.published_at
          ? [[t('Published', 'Terbit'), timestamp(detail.published_at)]]
          : []),
        ...(detail.expires_at
          ? [[t('Expires', 'Kedaluwarsa'), timestamp(detail.expires_at)]]
          : []),
        ...(detail.archived_at
          ? [[t('Archived', 'Diarsipkan'), timestamp(detail.archived_at)]]
          : []),
        [
          t('Expiry duration', 'Durasi berlaku'),
          `${detail.expiry_days} ${t('days', 'hari')}`,
        ],
        [
          t('Pin', 'Sematkan'),
          detail.draft.pinned
            ? detail.draft.pinned_until
              ? timestamp(detail.draft.pinned_until)
              : t('Permanent', 'Permanen')
            : t('Off', 'Mati'),
        ],
        ...(detail.draft.notify_recipients === undefined
          ? []
          : [
              [
                t('Notify recipients', 'Beri tahu penerima'),
                detail.draft.notify_recipients
                  ? t('Enabled', 'Aktif')
                  : t('Off', 'Mati'),
              ],
            ]),
      ]
    : []
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size={mobile ? 'full' : 'wide'}
        layout="scroll"
        showCloseButton={false}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Tabs
          value={active}
          onValueChange={(value) => {
            if (
              value === 'overview' ||
              (value === 'delivery' && hasDelivery) ||
              (value === 'readers' && hasReaders)
            )
              onTabChange?.(value)
          }}
          className="min-h-0 flex-1 gap-0 overflow-hidden"
        >
          <DialogHeader
            className={
              'relative shrink-0 border-b px-4 pt-4 pr-14 md:px-5 md:pt-5 md:pr-14' +
              (hasDelivery || hasReaders ? '' : ' pb-4 md:pb-5')
            }
          >
            <DialogTitle className="break-words text-lg">
              {detail?.title ?? t('View announcement', 'Lihat pengumuman')}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {t(
                'Read-only announcement details.',
                'Detail pengumuman hanya baca.',
              )}
            </DialogDescription>
            {detail && (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <Badge variant="outline">{detail.audienceLabel}</Badge>
                <AnnouncementStatusBadge status={detail.status} />
                {detail.draft.pinned && (
                  <Badge variant="outline" className="gap-1">
                    <Pin aria-hidden className="size-3" />
                    {t('Pinned', 'Disematkan')}
                  </Badge>
                )}
                {(detail.scheduled_at ?? detail.published_at) &&
                  timestamp((detail.scheduled_at ?? detail.published_at)!)}
              </div>
            )}
            <DialogClose asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="absolute top-3 right-3 min-h-11 min-w-11 md:min-h-0 md:min-w-0"
                aria-label={t('Close', 'Tutup')}
              >
                <X aria-hidden />
              </Button>
            </DialogClose>
            {(hasDelivery || hasReaders) && (
              <TabsList
                variant="line"
                className="-mb-px w-full max-w-full self-start overflow-x-auto"
              >
                <TabsTrigger value="overview" className="px-2 sm:px-3">
                  {t('Overview', 'Ringkasan')}
                </TabsTrigger>
                {hasDelivery && (
                  <TabsTrigger value="delivery" className="px-2 sm:px-3">
                    {t('Delivery', 'Pengiriman')}
                  </TabsTrigger>
                )}
                {hasReaders && (
                  <TabsTrigger value="readers" className="px-2 sm:px-3">
                    {t('Readers', 'Pembaca')}
                    {typeof detail?.reader_count === 'number' && (
                      <Badge variant="secondary">{detail.reader_count}</Badge>
                    )}
                  </TabsTrigger>
                )}
              </TabsList>
            )}
          </DialogHeader>
          <DialogBody>
            <TabsContent value="overview">
              {detail ? (
                <Card className="w-full min-w-0 gap-0 py-0">
                  <CardSectionHeader>
                    <CardTitle>{t('Announcement', 'Pengumuman')}</CardTitle>
                  </CardSectionHeader>
                  <CardContent className="min-w-0 space-y-5 p-4">
                    <AnnouncementMarkdown value={detail.draft.body_markdown} />
                    <dl className="grid min-w-0 gap-3 border-t pt-4 sm:grid-cols-2">
                      {fields.map(([label, value]) => (
                        <div className="min-w-0 space-y-1" key={String(label)}>
                          <dt className="text-xs text-muted-foreground">
                            {label}
                          </dt>
                          <dd className="break-words text-sm font-medium">
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </CardContent>
                </Card>
              ) : view.kind === 'loading' ? (
                <div role="status" aria-busy="true" className="space-y-3">
                  <span className="sr-only">
                    {t('Loading announcement…', 'Memuat pengumuman…')}
                  </span>
                  <Skeleton className="h-6 w-36" />
                  <Skeleton className="h-8 w-3/4" />
                  <Skeleton className="h-32 w-full" />
                </div>
              ) : (
                <div
                  role={view.kind === 'error' ? 'alert' : 'status'}
                  className="space-y-3 rounded-lg border p-4 text-sm text-muted-foreground"
                >
                  <p>
                    {view.kind === 'error'
                      ? t(
                          'Could not load the announcement.',
                          'Gagal memuat pengumuman.',
                        )
                      : t(
                          'Announcement unavailable.',
                          'Pengumuman tidak tersedia.',
                        )}
                  </p>
                  {view.kind === 'error' && (
                    <Button variant="outline" onClick={onRetry}>
                      {t('Retry', 'Coba lagi')}
                    </Button>
                  )}
                </div>
              )}
            </TabsContent>
            {hasReaders && (
              <TabsContent value="readers">
                <AnnouncementReadersPanel
                  view={readersView ?? { kind: 'loading' }}
                  page={readersPage}
                  pageSize={readersPageSize}
                  onPageChange={onReadersPage ?? (() => undefined)}
                  onRetry={onReadersRetry ?? (() => undefined)}
                  formatDate={formatDate}
                  exportContext={
                    detail?.capabilities.canExportReaders === true
                      ? { announcementId: detail.id, teamId: readersTeamId }
                      : undefined
                  }
                />
              </TabsContent>
            )}
            {hasDelivery && (
              <TabsContent value="delivery">
                {deliveryView?.kind === 'ready' ? (
                  <AnnouncementDeliverySummaryCard view={deliveryView} />
                ) : (
                  <p
                    role="status"
                    className="rounded-lg border p-4 text-sm text-muted-foreground"
                  >
                    {deliveryView?.kind === 'error' ||
                    deliveryView?.kind === 'unavailable'
                      ? t(
                          'Delivery summary unavailable.',
                          'Ringkasan pengiriman tidak tersedia.',
                        )
                      : t(
                          'Checking delivery status…',
                          'Memeriksa status pengiriman…',
                        )}
                  </p>
                )}
              </TabsContent>
            )}
          </DialogBody>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
