import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

export function TotpEnrollmentCancelDialog({
  open,
  onOpenChange,
  onCancel,
  busy,
  failed,
  t,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCancel: () => void
  busy: boolean
  failed: boolean
  t: (en: string, id: string) => string
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(
              'Cancel authenticator setup?',
              'Batalkan pengaturan autentikator?',
            )}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              'The unfinished setup and its recovery codes will be discarded. You can set up an authenticator again later.',
              'Pengaturan yang belum selesai dan kode pemulihannya akan dibuang. Anda dapat mengatur autentikator kembali nanti.',
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failed && (
          <Alert variant="destructive">
            <AlertDescription>
              {t(
                'This enrollment could not be cancelled. It may have changed or already been activated. Refresh and review the current setup before trying again.',
                'Pengaturan ini tidak dapat dibatalkan. Pengaturan mungkin telah berubah atau sudah aktif. Muat ulang dan tinjau pengaturan saat ini sebelum mencoba lagi.',
              )}
            </AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" disabled={busy}>
            {t('Keep setting up', 'Lanjutkan pengaturan')}
          </AlertDialogCancel>
          <Button
            type="button"
            className="min-h-11"
            variant="destructive"
            disabled={busy}
            aria-busy={busy}
            onClick={onCancel}
          >
            {busy
              ? t('Please wait…', 'Mohon tunggu…')
              : t('Cancel setup', 'Batalkan pengaturan')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
