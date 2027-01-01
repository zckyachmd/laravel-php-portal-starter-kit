import { KeyRound, ShieldCheck, LoaderCircle, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AuthError } from './auth-action'
import { useAuthLanguage } from './auth-language-context'
import {
  PasskeyAlreadyRegistered,
  PasskeyCancelled,
  PasskeyUnavailable,
} from '../api/passkey-client'

export function PasskeyErrorNotice({
  error,
  guest = false,
}: {
  error: unknown
  guest?: boolean
}) {
  const { t } = useAuthLanguage()
  if (error instanceof PasskeyCancelled && guest)
    return (
      <Alert role="status" className="bg-accent/40 border-accent">
        <Info aria-hidden="true" />
        <AlertTitle>
          {t('Verification not completed', 'Verifikasi belum selesai')}
        </AlertTitle>
        <AlertDescription>
          {t(
            'Try again to continue. Your progress will not be lost.',
            'Coba lagi untuk melanjutkan. Progres Anda tidak hilang.',
          )}
        </AlertDescription>
      </Alert>
    )
  if (error instanceof PasskeyCancelled)
    return (
      <Alert role="status">
        <AlertDescription>
          {t(
            'Passkey request cancelled. Try again when ready.',
            'Permintaan passkey dibatalkan. Coba lagi saat siap.',
          )}
        </AlertDescription>
      </Alert>
    )
  if (error instanceof PasskeyUnavailable)
    return (
      <Alert>
        <AlertDescription>
          {t(
            'Passkeys are unavailable on this browser or connection.',
            'Passkey tidak tersedia di browser atau koneksi ini.',
          )}
        </AlertDescription>
      </Alert>
    )
  if (error instanceof PasskeyAlreadyRegistered)
    return (
      <Alert>
        <AlertDescription>
          {t(
            'This passkey is already registered. Use another security device.',
            'Passkey ini sudah terdaftar. Gunakan perangkat keamanan lain.',
          )}
        </AlertDescription>
      </Alert>
    )
  return <AuthError error={error} />
}
export function PasskeyVisual({
  pending,
  children,
  guest = false,
}: {
  pending: boolean
  children?: ReactNode
  guest?: boolean
}) {
  const { t } = useAuthLanguage()
  if (guest && pending)
    return (
      <div
        role="status"
        className="auth-passkey-wait flex gap-3 rounded-lg border bg-muted/35 p-3"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mt-1 size-6 shrink-0 text-sidebar-primary motion-safe:animate-spin"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">
            {t('Waiting for your device', 'Menunggu perangkat Anda')}
          </p>
          <p className="text-sm text-muted-foreground">{children}</p>
          <div className="auth-passkey-progress" aria-hidden="true">
            <span />
          </div>
        </div>
      </div>
    )
  return (
    <div className="relative grid place-items-center rounded-xl bg-accent/60 p-5 overflow-hidden">
      <div className="flex items-center gap-4 relative z-10">
        <span
          className={
            'grid size-12 place-items-center rounded-xl bg-card border shadow-sm ' +
            (pending ? 'motion-safe:animate-pulse' : '')
          }
        >
          <KeyRound aria-hidden="true" />
        </span>
        <span aria-hidden="true" className="h-px w-7 bg-primary/40" />
        <span className="grid size-12 place-items-center rounded-xl bg-primary text-primary-foreground">
          <ShieldCheck aria-hidden="true" />
        </span>
      </div>
      {children && (
        <p
          role="status"
          className="mt-3 text-sm text-center text-muted-foreground"
        >
          {children}
        </p>
      )}
    </div>
  )
}
