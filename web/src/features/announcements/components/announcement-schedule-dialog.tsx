import { emailReviewLabel } from '../announcement-state'
import { useState } from 'react'
import { useAnnouncementClock } from '../use-announcement-clock'
import { DateField } from '@/components/shared/date-field'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { instantToWallMinute } from '@/components/shared/zoned-date-time'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuthLanguage } from '@/features/auth'
import {
  announcementScheduleInput,
  type AnnouncementScheduleInput,
} from '../announcement-schedule-state'
import type { AnnouncementScheduleReview } from '../api/announcement-client'
import type { AnnouncementManagementRow } from '../announcement-state'

export function AnnouncementScheduleDialog({
  row,
  timezone,
  review,
  busy,
  onClose,
  onReview,
  onReset,
  onVerify,
}: {
  row: AnnouncementManagementRow
  timezone: string
  review?: AnnouncementScheduleReview
  busy: boolean
  onClose: () => void
  onReview: (input: AnnouncementScheduleInput) => void
  onReset: () => void
  onVerify: () => void
}) {
  const { t, language } = useAuthLanguage()
  const [zone, setZone] = useState(row.scheduled_timezone ?? timezone)
  const initialWall = row.scheduled_at
    ? instantToWallMinute(new Date(row.scheduled_at), zone)
    : ''
  const [date, setDate] = useState(initialWall.slice(0, 10))
  const [time, setTime] = useState(initialWall.slice(11, 16))
  const now = useAnnouncementClock()
  const input = announcementScheduleInput(date, time, zone, now)
  const zones = Array.from(
    new Set([zone, 'UTC', ...Intl.supportedValuesOf('timeZone')]),
  ).map((value) => ({ value, label: value.replaceAll('_', ' ') }))
  const cancel = review?.action === 'cancel-schedule'
  const dateLabel = (value: string, timeZone: string) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(value))
  const instant = review?.scheduledAt ?? input?.instant
  const shownZone = review?.timezone ?? zone

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent size="standard" layout="scroll" showCloseButton={false}>
        <DialogHeader className="border-b px-4 py-4 md:px-5">
          <DialogTitle>
            {cancel
              ? t('Cancel schedule', 'Batalkan jadwal')
              : t('Schedule announcement', 'Jadwalkan pengumuman')}
          </DialogTitle>
          <DialogDescription className="break-words">
            {row.title} · {row.audienceLabel}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {!review && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <DateField
                  kind="date"
                  label={t('Publish date', 'Tanggal terbit')}
                  value={date}
                  onChange={setDate}
                  min={instantToWallMinute(new Date(now), zone).slice(0, 10)}
                  disabled={busy}
                />
                <DateField
                  kind="time"
                  label={t('Local time', 'Waktu lokal')}
                  value={time}
                  onChange={setTime}
                  disabled={busy}
                />
              </div>
              <SearchableOptionSelect
                label={t('Timezone', 'Zona waktu')}
                value={zone}
                options={zones}
                onChange={setZone}
                allowClear={false}
                responsiveSheet
                disabled={busy}
              />
              {date && time && !input && (
                <p role="status" className="text-xs text-destructive">
                  {t(
                    'Choose a valid, unambiguous future local time.',
                    'Pilih waktu lokal mendatang yang valid dan tidak ambigu.',
                  )}
                </p>
              )}
            </>
          )}
          {instant && (
            <dl className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                <dt className="text-muted-foreground">
                  {t('Local publish', 'Terbit lokal')}
                </dt>
                <dd className="break-words font-medium">
                  {dateLabel(instant, shownZone)} · {shownZone}
                </dd>
              </div>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                <dt className="text-muted-foreground">
                  {t('UTC equivalent', 'Waktu UTC')}
                </dt>
                <dd>{dateLabel(instant, 'UTC')} UTC</dd>
              </div>
            </dl>
          )}
          {cancel ? (
            <p className="rounded-lg border bg-muted/20 p-3 text-sm">
              {t(
                'The announcement returns to Draft. Nothing will be published or sent.',
                'Pengumuman kembali menjadi draft. Tidak ada penerbitan atau pengiriman.',
              )}
            </p>
          ) : (
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              <p>
                {t(
                  'Expiry starts only after successful publication.',
                  'Masa berlaku dimulai setelah penerbitan berhasil.',
                )}
              </p>
              <p>
                {t('Notifications', 'Notifikasi')}:{' '}
                {review
                  ? review.notifyRecipients
                    ? t('On', 'Aktif')
                    : t('Off', 'Nonaktif')
                  : t(
                      'Follows this announcement’s setting.',
                      'Mengikuti pengaturan pengumuman.',
                    )}
              </p>
              {review?.estimatedAccounts != null && (
                <p className="text-muted-foreground">
                  {review.estimatedAccounts}{' '}
                  {t(
                    'eligible accounts (estimate)',
                    'akun memenuhi syarat (perkiraan)',
                  )}
                </p>
              )}
              {review && (
                <p>
                  {t('Email delivery', 'Pengiriman email')}:{' '}
                  {emailReviewLabel(
                    review.emailReason,
                    review.estimatedEmailAccounts,
                    t,
                  )}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {t(
                  'No reader access or notification before publication.',
                  'Tidak ada akses baca atau notifikasi sebelum diterbitkan.',
                )}
              </p>
            </div>
          )}
        </DialogBody>
        <DialogFooter layout="attached">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('Cancel', 'Batal')}
          </Button>
          {review && !cancel && (
            <Button variant="outline" onClick={onReset} disabled={busy}>
              {t('Edit time', 'Ubah waktu')}
            </Button>
          )}
          {review ? (
            <Button disabled={busy} onClick={onVerify}>
              {cancel
                ? t('Confirm cancellation', 'Konfirmasi pembatalan')
                : t('Confirm schedule', 'Konfirmasi jadwal')}
            </Button>
          ) : (
            <Button
              disabled={busy || !input}
              onClick={() => {
                const fresh = announcementScheduleInput(
                  date,
                  time,
                  zone,
                  Date.now(),
                )
                if (fresh) onReview(fresh)
              }}
            >
              {t('Review schedule', 'Tinjau jadwal')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
