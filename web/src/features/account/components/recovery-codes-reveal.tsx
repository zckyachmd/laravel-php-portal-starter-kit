import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, Copy, Download, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from '@/components/ui/dialog'
import { notifyPortal } from '@/components/shared/notify-portal'
import { downloadRecoveryCodes } from '@/components/shared/recovery-code-storage-state'
import {
  PasswordField,
  WorkingButton,
  useAuthLanguage,
  useSessionIdentity,
} from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import { viewRecoveryCodes } from '../api/recovery-code-view'
import { consumeRecoveryView } from './recovery-view-intent'

const revealLifetime = 60_000

type Failure = 'password' | 'ineligible' | 'expired' | 'rate' | 'unknown'

export function RecoveryCodesReveal({
  available,
  remaining,
  total,
  onReceiptClose,
}: {
  available: boolean
  remaining: number | null
  total: number | null
  onReceiptClose?: () => void
}) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const accountId = session.user?.id ?? ''
  const eligible =
    available &&
    (session.state === 'authenticated' || session.state === 'team_workspace') &&
    !!accountId &&
    remaining !== null &&
    remaining > 0
  const [open, setOpen] = useState(!!onReceiptClose)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [count, setCount] = useState<number | null>(null)
  const [visibleCodes, setVisibleCodes] = useState<string[] | null>(null)
  const shown = visibleCodes !== null
  const [copying, setCopying] = useState(false)
  const codes = useRef<string[]>([])
  const generation = useRef(0)
  const inFlight = useRef(false)
  const expires = useRef(0)
  const intentChecked = useRef(false)
  const close = useCallback(() => {
    generation.current++
    inFlight.current = false
    expires.current = 0
    codes.current = []
    setOpen(false)
    setPassword('')
    setBusy(false)
    setFailure(null)
    setCount(null)
    setVisibleCodes(null)
    setCopying(false)
    onReceiptClose?.()
  }, [onReceiptClose])

  useEffect(() => {
    if (onReceiptClose) return
    const timer = window.setTimeout(() => {
      if (intentChecked.current) return
      intentChecked.current = true
      if (consumeRecoveryView(accountId) && eligible) setOpen(true)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [accountId, eligible, onReceiptClose])
  useEffect(() => {
    if (!eligible) {
      generation.current++
      expires.current = 0
      codes.current = []
      queueMicrotask(close)
    }
  }, [accountId, eligible, close, remaining, total])
  useEffect(
    () => () => {
      generation.current++
      expires.current = 0
      codes.current = []
    },
    [],
  )
  useEffect(() => {
    if (!open) return
    const hidden = () => {
      if (document.hidden) close()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', close)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', close)
    }
  }, [open, close])
  useEffect(() => {
    if (!open || count === null) return
    const timeout = window.setTimeout(
      close,
      Math.max(0, expires.current - Date.now()),
    )
    return () => window.clearTimeout(timeout)
  }, [count, open, close])

  async function verify() {
    if (!eligible || !open || inFlight.current || !password) return
    const request = ++generation.current
    const currentPassword = password
    setPassword('')
    setFailure(null)
    setBusy(true)
    inFlight.current = true
    try {
      const result = await viewRecoveryCodes({
        current_password: currentPassword,
      })
      if (generation.current !== request) return
      codes.current = result.codes
      expires.current = Date.now() + revealLifetime
      setCount(result.codes.length)
      setVisibleCodes(null)
    } catch (error) {
      if (generation.current !== request) return
      const status = error instanceof ApiHttpError ? error.status : 0
      setFailure(
        status === 422
          ? 'password'
          : status === 403 || status === 409
            ? 'ineligible'
            : status === 401 || status === 419
              ? 'expired'
              : status === 429
                ? 'rate'
                : 'unknown',
      )
    } finally {
      if (generation.current === request) {
        inFlight.current = false
        setBusy(false)
      }
    }
  }

  function canUse() {
    if (
      !eligible ||
      !open ||
      expires.current <= Date.now() ||
      !codes.current.length
    ) {
      close()
      return false
    }
    return true
  }
  const feedback = (title: string, variant: 'success' | 'error') =>
    notifyPortal({
      operationId: 'account.recovery-view.export',
      title,
      variant,
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
  async function copyCodes() {
    if (!shown || copying || !canUse()) return
    const request = generation.current
    setCopying(true)
    try {
      await navigator.clipboard.writeText(codes.current.join('\n'))
      if (generation.current === request)
        feedback(
          t('Recovery codes copied', 'Kode pemulihan disalin'),
          'success',
        )
    } catch {
      if (generation.current === request)
        feedback(
          t('Could not copy recovery codes', 'Kode pemulihan gagal disalin'),
          'error',
        )
    } finally {
      if (generation.current === request) setCopying(false)
    }
  }
  function download() {
    if (!shown || !canUse()) return
    try {
      downloadRecoveryCodes(codes.current)
      feedback(t('Download requested', 'Unduhan diminta'), 'success')
    } catch {
      feedback(
        t('Could not download recovery codes', 'Kode pemulihan gagal diunduh'),
        'error',
      )
    }
  }
  if (!eligible) return null
  return (
    <>
      {!onReceiptClose && (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Eye aria-hidden="true" />
          {t('View codes', 'Lihat kode')}
        </Button>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) close()
        }}
      >
        <DialogContent
          size={count === null ? 'standard' : 'wide'}
          layout={count === null ? 'default' : 'scroll'}
          showCloseButton={false}
          className={
            count === null
              ? undefined
              : 'portal-recovery-feedback-dialog max-w-[min(51.25rem,calc(100%_-_2rem))]'
          }
        >
          <DialogHeader>
            <DialogTitle>
              {count === null
                ? t(
                    'View remaining recovery codes',
                    'Lihat kode pemulihan tersisa',
                  )
                : t('Remaining recovery codes', 'Kode pemulihan tersisa')}
            </DialogTitle>
            <DialogDescription>
              {count === null
                ? t(
                    'Confirm your current password to view unused codes. This is a separate security check after sign-in.',
                    'Konfirmasi kata sandi saat ini untuk melihat kode tersisa. Ini pemeriksaan keamanan terpisah setelah masuk.',
                  )
                : t(
                    'Keep these one-time codes somewhere private. Closing this view clears the codes from this screen.',
                    'Simpan kode sekali pakai ini secara pribadi. Menutup tampilan ini menghapus kode dari layar.',
                  )}
            </DialogDescription>
          </DialogHeader>
          {count === null ? (
            <>
              <form
                id="view-recovery-proof"
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void verify()
                }}
              >
                <PasswordField
                  id="view-recovery-password"
                  label={t('Current password', 'Kata sandi saat ini')}
                  value={password}
                  onChange={(value) => {
                    setPassword(value)
                    setFailure(null)
                  }}
                  disabled={busy}
                  error={
                    failure === 'password'
                      ? t(
                          'Current password is incorrect or invalid.',
                          'Kata sandi saat ini salah atau tidak valid.',
                        )
                      : undefined
                  }
                />
                {failure && failure !== 'password' && (
                  <p role="alert" className="text-sm text-destructive">
                    {failure === 'ineligible'
                      ? t(
                          'Recovery codes cannot be viewed now. Close and continue to Account Security.',
                          'Kode pemulihan tidak dapat dilihat sekarang. Tutup dan lanjutkan ke Keamanan Akun.',
                        )
                      : failure === 'expired'
                        ? t(
                            'Your security session expired. Sign in again.',
                            'Sesi keamanan Anda berakhir. Masuk kembali.',
                          )
                        : failure === 'rate'
                          ? t(
                              'Too many attempts. Wait and try again.',
                              'Terlalu banyak percobaan. Tunggu dan coba lagi.',
                            )
                          : t(
                              'Unable to complete this request. Try again.',
                              'Permintaan tidak dapat diselesaikan. Coba lagi.',
                            )}
                  </p>
                )}
                <div className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
                  <LockKeyhole
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {t(
                      'Only your own unused codes are shown. Viewing them does not replace or consume a code.',
                      'Hanya kode tersisa milik Anda yang ditampilkan. Melihatnya tidak mengganti atau memakai kode.',
                    )}
                  </span>
                </div>
              </form>
              <DialogFooter className="account-action-row">
                <Button variant="outline" type="button" onClick={close}>
                  {t('Cancel', 'Batal')}
                </Button>
                <WorkingButton
                  type="submit"
                  form="view-recovery-proof"
                  busy={busy}
                  disabled={!password || busy}
                >
                  {t('Verify and view', 'Verifikasi dan lihat')}
                </WorkingButton>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogBody className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
                  <span>{t('Unused codes', 'Kode tersisa')}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {total !== null
                      ? t(count + ' of ' + total, count + ' dari ' + total)
                      : count}
                  </span>
                </div>
                {count > 0 ? (
                  <>
                    <ul
                      aria-label={t(
                        'Remaining recovery codes',
                        'Kode pemulihan tersisa',
                      )}
                      className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4"
                    >
                      {Array.from({ length: count }, (_, index) => (
                        <li
                          key={index}
                          className="min-w-0 grid min-h-11 place-items-center rounded-md border bg-card p-2 text-center font-mono text-sm [overflow-wrap:anywhere]"
                        >
                          <code>{visibleCodes?.[index] ?? '••••–••••'}</code>
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 min-w-max flex-[1_0_auto] whitespace-nowrap max-[359px]:w-full"
                        onClick={() => {
                          if (canUse())
                            setVisibleCodes(shown ? null : [...codes.current])
                        }}
                      >
                        {shown ? (
                          <EyeOff aria-hidden="true" />
                        ) : (
                          <Eye aria-hidden="true" />
                        )}
                        {shown
                          ? t('Hide codes', 'Sembunyikan kode')
                          : t('Show codes', 'Tampilkan kode')}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 min-w-max flex-[1_0_auto] whitespace-nowrap max-[359px]:w-full"
                        disabled={!shown || copying}
                        onClick={() => void copyCodes()}
                      >
                        <Copy aria-hidden="true" />
                        {t('Copy codes', 'Salin kode')}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 min-w-max flex-[1_0_auto] whitespace-nowrap max-[359px]:w-full"
                        aria-label={t(
                          'Download recovery codes',
                          'Unduh kode pemulihan',
                        )}
                        disabled={!shown}
                        onClick={download}
                      >
                        <Download aria-hidden="true" />
                        {t('Download', 'Unduh')}
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t(
                      'No unused codes remain. Close this view to replace your codes.',
                      'Tidak ada kode tersisa. Tutup tampilan ini untuk mengganti kode.',
                    )}
                  </p>
                )}
                <div className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
                  <LockKeyhole
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {t(
                      'Viewing does not consume or replace your codes. This view closes automatically after one minute.',
                      'Melihat kode tidak memakai atau menggantinya. Tampilan ini menutup otomatis setelah satu menit.',
                    )}
                  </span>
                </div>
              </DialogBody>
              <DialogFooter className="account-action-row">
                <Button type="button" onClick={close}>
                  {t('Close', 'Tutup')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
