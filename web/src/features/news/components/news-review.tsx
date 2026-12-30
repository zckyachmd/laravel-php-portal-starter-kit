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
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardSectionHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuthLanguage } from '@/features/auth'
import type {
  NewsDeliverySummary,
  NewsPolicy,
  NewsReview,
  NewsView,
} from '../news-state'
export function NewsMutationReview({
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
  review: NewsReview | null
  canConfirm: boolean
  busy?: boolean
  onClose: () => void
  onVerify: () => void
  formatDate: (value: string) => string
}) {
  const { t } = useAuthLanguage()
  const publish = kind === 'publish'
  const title = publish
    ? t('Publish confirmation', 'Konfirmasi penerbitan')
    : t('Archive announcement', 'Arsipkan pengumuman')
  return (
    <Dialog
      open={open && !!review && canConfirm}
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <DialogContent size="lg" layout="scroll" showCloseButton={!busy}>
        <DialogHeader className="border-b p-4 pr-12 md:p-5">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {publish
              ? t(
                  'Review the immutable audience before identity verification. Nothing is delivered before commit.',
                  'Tinjau audiens yang akan terkunci sebelum verifikasi identitas. Tidak ada pengiriman sebelum commit.',
                )
              : t(
                  'Review the consequences before continuing.',
                  'Tinjau konsekuensi sebelum melanjutkan.',
                )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          {review && (
            <>
              <Card className="gap-0 py-0">
                <CardSectionHeader>
                  <CardTitle>
                    {t('Target & scope', 'Target dan cakupan')}
                  </CardTitle>
                </CardSectionHeader>
                <CardContent className="space-y-3 p-3">
                  <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="text-xs text-muted-foreground">
                        {t('Exact title', 'Judul tepat')}
                      </dt>
                      <dd className="break-words font-medium">
                        {review.title}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {t('Audience', 'Audiens')}
                      </dt>
                      <dd className="break-words font-medium">
                        {review.audienceLabel}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {t('Revision', 'Revisi')}
                      </dt>
                      <dd>{review.revision}</dd>
                    </div>
                    {publish && review.expiresAt && (
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          {t('Expiry', 'Kedaluwarsa')}
                        </dt>
                        <dd>{formatDate(review.expiresAt)}</dd>
                      </div>
                    )}
                  </dl>
                  {publish && (
                    <div className="rounded-lg border bg-muted/40 p-3">
                      <p className="text-sm font-semibold">
                        {review.eligibleAccounts === null
                          ? t(
                              'Eligible recipient count unavailable',
                              'Jumlah penerima tidak tersedia',
                            )
                          : `${review.eligibleAccounts} ${t('eligible accounts', 'akun memenuhi syarat')}`}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t(
                          'Deduplicated estimate; current eligibility is rechecked on commit.',
                          'Estimasi terdeduplikasi; kelayakan diperiksa kembali saat commit.',
                        )}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
              {publish ? (
                <Card className="gap-0 py-0">
                  <CardSectionHeader>
                    <CardTitle>
                      {t('Delivery channels', 'Saluran pengiriman')}
                    </CardTitle>
                  </CardSectionHeader>
                  <CardContent className="space-y-3 p-3">
                    <div className="flex justify-between gap-2">
                      <span>{t('Inbox', 'Kotak masuk')}</span>
                      <Badge variant="secondary">{t('Primary', 'Utama')}</Badge>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Push</span>
                      <Badge variant="outline">
                        {review.delivery.push === 'available'
                          ? t('Optional · opt-in', 'Opsional · persetujuan')
                          : t('Unavailable', 'Tidak tersedia')}
                      </Badge>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Email</span>
                      <Badge variant="outline">
                        {review.delivery.email === 'available'
                          ? t('Optional · opt-in', 'Opsional · persetujuan')
                          : review.delivery.email === 'off'
                            ? 'OFF'
                            : t('Unavailable', 'Tidak tersedia')}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'External alerts contain no announcement content, team names, or recipient details.',
                        'Peringatan eksternal tidak berisi konten, nama tim, atau detail penerima.',
                      )}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="gap-0 py-0">
                  <CardSectionHeader>
                    <CardTitle>
                      {t('Consequences of archiving', 'Konsekuensi arsip')}
                    </CardTitle>
                  </CardSectionHeader>
                  <CardContent className="space-y-2 p-3 text-sm">
                    <p>
                      {t(
                        'Remove this announcement from active feeds.',
                        'Hapus pengumuman ini dari feed aktif.',
                      )}
                    </p>
                    <p>
                      {t(
                        'Cancel pending delivery; already delivered alerts may remain visible as unavailable.',
                        'Batalkan pengiriman tertunda; peringatan yang sudah dikirim dapat tetap terlihat sebagai tidak tersedia.',
                      )}
                    </p>
                    <p>
                      {t(
                        'Records remain under the retention policy.',
                        'Data tetap mengikuti kebijakan retensi.',
                      )}
                    </p>
                  </CardContent>
                </Card>
              )}
              <div className="rounded-lg border border-amber-600/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">
                {t(
                  'Fresh identity verification and exact authorization are required on the server.',
                  'Verifikasi identitas segar dan otorisasi tepat diwajibkan pada server.',
                )}
              </div>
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
                ? t('Review & verify', 'Tinjau & verifikasi')
                : t('Archive & verify', 'Arsipkan & verifikasi')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export function NewsPolicyReview({
  open,
  current,
  draft,
  canConfirm,
  busy = false,
  onClose,
  onVerify,
}: {
  open: boolean
  current: NewsPolicy
  draft: NewsPolicy | null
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
export function NewsDeliverySummaryCard({
  view,
  onClose,
}: {
  view: NewsView<NewsDeliverySummary>
  onClose: () => void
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
        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose}>
            {t('Close', 'Tutup')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
