import type { ReactNode } from 'react'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardSectionHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuthLanguage } from '@/features/auth'
import { emailReviewLabel } from '../announcement-state'
import type {
  AnnouncementDeliverySummary,
  AnnouncementPolicy,
  AnnouncementReview,
  AnnouncementView,
} from '../announcement-state'
function ReviewRow({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-3 px-3 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  )
}

export function AnnouncementMutationReview({
  open,
  kind,
  review,
  canConfirm,
  busy = false,
  onClose,
  onVerify,
  formatDate,
}: {
  open: boolean
  kind: 'publish' | 'archive'
  review: AnnouncementReview | null
  canConfirm: boolean
  busy?: boolean
  onClose: () => void
  onVerify: () => void
  formatDate: (value: string) => string
}) {
  const { t } = useAuthLanguage()
  const publish = kind === 'publish'
  const title = publish
    ? t('Review publication', 'Tinjau penerbitan')
    : t('Archive announcement', 'Arsipkan pengumuman')
  return (
    <Dialog
      open={open && !!review && canConfirm}
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <DialogContent size="standard" layout="scroll" showCloseButton={false}>
        <DialogHeader className="border-b p-4 md:p-5">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {publish
              ? t(
                  'Check the details before publishing.',
                  'Periksa detail sebelum menerbitkan.',
                )
              : t(
                  'Review what will happen when this announcement is archived.',
                  'Tinjau dampak pengarsipan pengumuman ini.',
                )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {review && (
            <>
              <div className="min-w-0">
                <p className="text-base font-semibold break-words">
                  {review.title}
                </p>
                <p className="mt-1 text-sm text-muted-foreground break-words">
                  {review.audienceLabel}
                </p>
              </div>
              {publish ? (
                <>
                  <dl className="divide-y rounded-lg border text-sm">
                    <ReviewRow label={t('Audience size', 'Jumlah audiens')}>
                      {review.eligibleAccounts === null
                        ? t('Unavailable', 'Tidak tersedia')
                        : `${review.eligibleAccounts} ${t('accounts (estimated)', 'akun (perkiraan)')}`}
                    </ReviewRow>
                    <ReviewRow label={t('Publish', 'Terbit')}>
                      {t('After verification', 'Setelah verifikasi')}
                    </ReviewRow>
                    <ReviewRow label={t('Expires', 'Kedaluwarsa')}>
                      {review.expiresAt
                        ? formatDate(review.expiresAt)
                        : t('Unavailable', 'Tidak tersedia')}
                    </ReviewRow>
                    <ReviewRow label={t('Pinned', 'Disematkan')}>
                      {!review.pinned
                        ? t('No', 'Tidak')
                        : review.pinnedUntil
                          ? formatDate(review.pinnedUntil)
                          : t('Until expiry', 'Hingga kedaluwarsa')}
                    </ReviewRow>
                    <ReviewRow label={t('Notifications', 'Notifikasi')}>
                      {review.notifyRecipients ? (
                        <>
                          <span>
                            {review.delivery.push === 'available'
                              ? t(
                                  'Inbox + browser push',
                                  'Kotak masuk + push browser',
                                )
                              : t('Inbox', 'Kotak masuk')}
                          </span>
                          <span className="block text-xs font-normal text-muted-foreground">
                            {review.notificationAccounts === null
                              ? t(
                                  'Recipient count unavailable',
                                  'Jumlah penerima tidak tersedia',
                                )
                              : `${review.notificationAccounts} ${t('recipients (estimated)', 'penerima (perkiraan)')}`}
                            {review.delivery.push === 'available' &&
                              t(
                                ' · Enabled devices only',
                                ' · Hanya perangkat aktif',
                              )}
                          </span>
                        </>
                      ) : (
                        t(
                          'Off · Dashboard and feed only',
                          'Nonaktif · Hanya dasbor dan feed',
                        )
                      )}
                    </ReviewRow>
                    <ReviewRow label={t('Email delivery', 'Pengiriman email')}>
                      {emailReviewLabel(
                        review.emailReason,
                        review.emailAccounts,
                        t,
                      )}
                    </ReviewRow>
                  </dl>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'Recipients are checked again at publication. Nothing is published or sent until you verify.',
                      'Penerima diperiksa kembali saat penerbitan. Tidak ada penerbitan atau pengiriman sebelum verifikasi.',
                    )}
                  </p>
                </>
              ) : (
                <ul className="space-y-2 rounded-lg border bg-muted/20 p-3 text-sm">
                  <li>
                    {t(
                      'Removed from active feeds.',
                      'Dihapus dari feed aktif.',
                    )}
                  </li>
                  <li>
                    {t(
                      'Pending alerts are cancelled; sent alerts may remain unavailable.',
                      'Notifikasi tertunda dibatalkan; notifikasi terkirim dapat tetap terlihat sebagai tidak tersedia.',
                    )}
                  </li>
                  <li>
                    {t(
                      'Records are kept according to the retention policy.',
                      'Data disimpan sesuai kebijakan retensi.',
                    )}
                  </li>
                </ul>
              )}
            </>
          )}
        </DialogBody>
        <DialogFooter layout="attached">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t('Cancel', 'Batal')}
          </Button>
          <Button
            variant={publish ? 'default' : 'destructive'}
            disabled={!review || !canConfirm || busy}
            onClick={onVerify}
          >
            {busy
              ? t('Please wait', 'Harap tunggu')
              : publish
                ? t('Verify & publish', 'Verifikasi & terbitkan')
                : t('Archive & verify', 'Arsipkan & verifikasi')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export function AnnouncementPolicyReview({
  open,
  current,
  draft,
  canConfirm,
  busy = false,
  onClose,
  onVerify,
}: {
  open: boolean
  current: AnnouncementPolicy
  draft: AnnouncementPolicy | null
  canConfirm: boolean
  busy?: boolean
  onClose: () => void
  onVerify: () => void
}) {
  const { t } = useAuthLanguage()
  return (
    <Dialog
      open={open && !!draft && canConfirm}
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <DialogContent size="md" layout="scroll" showCloseButton={!busy}>
        <DialogHeader className="border-b p-4 pr-12 md:p-5">
          <DialogTitle>
            {t('Review Announcement settings', 'Tinjau pengaturan pengumuman')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Changes require fresh identity verification.',
              'Perubahan memerlukan verifikasi identitas segar.',
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          {draft && (
            <>
              <dl className="divide-y rounded-lg border text-sm">
                {[
                  {
                    label: t('Availability', 'Ketersediaan'),
                    before: current.enabled ? 'ON' : 'OFF',
                    after: draft.enabled ? 'ON' : 'OFF',
                  },
                  {
                    label: t(
                      'Default expiry (days)',
                      'Kedaluwarsa bawaan (hari)',
                    ),
                    before: current.default_expiry_days,
                    after: draft.default_expiry_days,
                  },
                  {
                    label: t(
                      'Archived retention (days)',
                      'Retensi arsip (hari)',
                    ),
                    before: current.archive_retention_days,
                    after: draft.archive_retention_days,
                  },
                ]
                  .filter((x) => x.before !== x.after)
                  .map((x) => (
                    <div
                      key={x.label}
                      className="flex flex-wrap justify-between gap-2 p-3"
                    >
                      <dt>{x.label}</dt>
                      <dd className="font-medium">
                        {x.before} → {x.after}
                      </dd>
                    </div>
                  ))}
              </dl>
              {current.enabled && !draft.enabled && (
                <p className="rounded-lg border border-amber-600/30 bg-amber-500/5 p-3 text-sm">
                  {t(
                    'Turning Announcements off blocks feed access and pending delivery without immediately deleting records.',
                    'Menonaktifkan pengumuman memblokir feed dan pengiriman tertunda tanpa langsung menghapus data.',
                  )}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {t(
                  'This does not grant any user or role additional permissions.',
                  'Ini tidak memberi izin tambahan kepada pengguna atau peran.',
                )}
              </p>
            </>
          )}
        </DialogBody>
        <DialogFooter layout="attached">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t('Cancel', 'Batal')}
          </Button>
          <Button disabled={!draft || !canConfirm || busy} onClick={onVerify}>
            {t('Review & verify', 'Tinjau & verifikasi')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export function AnnouncementDeliverySummaryCard({
  view,
  onClose,
}: {
  view: AnnouncementView<AnnouncementDeliverySummary>
  onClose?: () => void
}) {
  const { t } = useAuthLanguage()
  if (view.kind !== 'ready') return null
  const stats = [
    ['Eligible', 'Memenuhi syarat', view.data.eligible],
    ['Inbox created', 'Inbox dibuat', view.data.inboxCreated],
    ['Queued', 'Antrean', view.data.queued],
    ['Provider accepted', 'Diterima provider', view.data.accepted],
    ['Skipped', 'Dilewati', view.data.skipped],
    ['Failed', 'Gagal', view.data.failed],
    ['Unconfirmed', 'Belum terkonfirmasi', view.data.unknown],
    ['Pending', 'Tertunda', view.data.pending],
  ] as const
  return (
    <Card className="gap-0 py-0">
      <CardSectionHeader>
        <CardTitle>{t('Delivery summary', 'Ringkasan pengiriman')}</CardTitle>
      </CardSectionHeader>
      <CardContent className="space-y-4 p-4">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(([en, id, count]) => (
            <div key={en} className="rounded-md border p-3">
              <dt className="text-xs text-muted-foreground">{t(en, id)}</dt>
              <dd className="text-lg font-semibold tabular-nums">{count}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">
          {t(
            'Accepted is not proof of delivery. Unknown outcomes are not automatically retried.',
            'Diterima bukan bukti terkirim. Hasil tidak diketahui tidak otomatis dicoba ulang.',
          )}
        </p>
        {onClose && (
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>
              {t('Close', 'Tutup')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
