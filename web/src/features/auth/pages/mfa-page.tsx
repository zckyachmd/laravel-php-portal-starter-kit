import { useEffect, useState, type FormEvent } from 'react'
import { Copy, KeyRound } from 'lucide-react'
import { ChallengeInput } from '@/components/shared/challenge-input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiHttpError } from '@/services/api/client'
import { AuthHeading, AuthLayout, BackAction } from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import {
  AuthError,
  AuthOperationFeedback,
  WorkingButton,
} from '../components/auth-action'
import { notifyPortal } from '@/components/shared/notify-portal'
import { RecoveryCodeStorage } from '@/components/shared/recovery-code-storage'
import { TotpEnrollmentCancelDialog } from '@/components/shared/totp-enrollment-cancel-dialog'
import { canAcknowledgeRecoveryCodes } from '@/components/shared/recovery-code-storage-state'
import { AuthenticatorApps } from '@/components/shared/authenticator-apps'
import { useAuthAction } from '../components/auth-action-state'
import { PasswordField } from '../components/password-field'
import { SignOutButton } from '../components/sign-out-button'
import {
  acknowledgeRecoveryCodes,
  cancelTotpEnrollment,
  confirmPassword,
  confirmTotp,
  enableTotp,
  getRecoveryCodes,
  getTotpKey,
  getTotpQr,
} from '../api/auth-client'
import { Input } from '@/components/ui/input'
import {
  browserPasskeysAvailable,
  registerPasskey,
} from '../api/passkey-client'
import { PasskeyErrorNotice, PasskeyVisual } from '../components/passkey-action'
import { safeQrSource } from '../api/session-state'
import { useAuthOptions, useSessionRefresh } from '../api/use-auth-session'

async function copyText(value: string) {
  if (!navigator.clipboard) throw new Error('Clipboard unavailable')
  await navigator.clipboard.writeText(value)
}

function PasswordProof({
  busy,
  onSubmit,
  error,
  description,
}: {
  busy: boolean
  onSubmit: (password: string) => void
  error: unknown
  description: string
}) {
  const { t } = useAuthLanguage()
  const passwordError =
    error instanceof ApiHttpError && error.status === 422
      ? t('Your password is incorrect.', 'Kata sandi Anda salah.')
      : undefined
  const [password, setPassword] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit(password)
    setPassword('')
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <AuthHeading
        title={t('Confirm your password', 'Konfirmasi kata sandi')}
        description={description}
      />
      <AuthOperationFeedback
        error={error}
        operationId="auth.password-confirm"
        fieldHandled={!!passwordError}
      />
      <PasswordField
        value={password}
        onChange={setPassword}
        disabled={busy}
        error={passwordError}
        label={t('Current password', 'Kata sandi saat ini')}
      />
      <WorkingButton
        type="submit"
        className="w-full"
        busy={busy}
        disabled={!password}
      >
        {t('Continue', 'Lanjutkan')}
      </WorkingButton>
    </form>
  )
}

export function MfaEnrollmentPage() {
  const { t, language } = useAuthLanguage()
  const action = useAuthAction()
  const copy = useAuthAction()
  const passkey = useAuthAction()
  const options = useAuthOptions()
  const [method, setMethod] = useState<'totp' | 'passkey'>('totp')
  const [keyName, setKeyName] = useState('')
  const [keyPassword, setKeyPassword] = useState('')
  const passkeysEligible =
    !options.isError &&
    options.data?.passkeys_enabled &&
    browserPasskeysAvailable()
  const refresh = useSessionRefresh()
  const [setup, setSetup] = useState<{ qr: string; key: string } | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const cancellation = useAuthAction()
  function cancelSetup() {
    void cancellation.run(async () => {
      await cancelTotpEnrollment()
      setCancelOpen(false)
      reset()
      await refresh()
    })
  }
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const codeError =
    setup && action.error instanceof ApiHttpError && action.error.status === 422
      ? t(
          'The verification code is invalid or expired.',
          'Kode verifikasi tidak valid atau kedaluwarsa.',
        )
      : undefined
  function reset() {
    setSetup(null)
    setCode('')
    setCopied(false)
    action.clear()
  }
  function unlock(password: string) {
    void action.run(async () => {
      await confirmPassword(password)
      await enableTotp()
      const [qr, key] = await Promise.all([getTotpQr(), getTotpKey()])
      setSetup({ qr: safeQrSource(qr.svg), key })
    })
  }
  function verify(event: FormEvent) {
    event.preventDefault()
    void action.run(
      async () => {
        await confirmTotp(code)
        reset()
        await refresh()
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 423) {
          setSetup(null)
          setCode('')
        }
      },
    )
  }
  return (
    <AuthLayout wide={!!setup}>
      {method === 'passkey' ? (
        <>
          <BackAction
            disabled={passkey.busy}
            onClick={() => {
              setMethod('totp')
              setKeyPassword('')
              passkey.clear()
            }}
          >
            {t('Use authenticator instead', 'Gunakan autentikator')}
          </BackAction>
          <AuthHeading
            title={t('Set up a passkey', 'Siapkan passkey')}
            description={t(
              'Confirm your password and use your device to register a passkey for secure sign in.',
              'Konfirmasi kata sandi dan gunakan perangkat untuk mendaftarkan passkey agar proses masuk aman.',
            )}
          />
          <PasskeyVisual pending={passkey.busy}>
            {passkey.busy
              ? t(
                  'Follow the prompt on your device.',
                  'Ikuti petunjuk pada perangkat Anda.',
                )
              : t(
                  'Use the security method offered by your browser.',
                  'Gunakan metode keamanan yang ditawarkan browser.',
                )}
          </PasskeyVisual>
          <PasskeyErrorNotice error={passkey.error} />
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              void passkey.run(async () => {
                await confirmPassword(keyPassword)
                setKeyPassword('')
                await registerPasskey(keyName.trim())
                await refresh()
              })
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="enrollment-passkey-name">
                {t('Passkey name', 'Nama passkey')}
              </Label>
              <Input
                id="enrollment-passkey-name"
                value={keyName}
                maxLength={255}
                required
                disabled={passkey.busy}
                onChange={(e) => setKeyName(e.target.value)}
              />
            </div>
            <PasswordField
              id="enrollment-passkey-password"
              label={t('Current password', 'Kata sandi saat ini')}
              value={keyPassword}
              onChange={setKeyPassword}
              disabled={passkey.busy}
            />
            <WorkingButton
              type="submit"
              className="w-full"
              busy={passkey.busy}
              disabled={!keyName.trim() || !keyPassword || !passkeysEligible}
            >
              {t('Register passkey', 'Daftarkan passkey')}
            </WorkingButton>
          </form>
        </>
      ) : !setup ? (
        <PasswordProof
          busy={action.busy}
          onSubmit={unlock}
          error={action.error}
          description={t(
            'Two-factor authentication is required. Confirm your current password to set up your authenticator app.',
            'Autentikasi dua faktor diperlukan. Konfirmasi kata sandi saat ini untuk mengatur aplikasi autentikator.',
          )}
        />
      ) : (
        <>
          <BackAction
            disabled={action.busy || cancellation.busy}
            onClick={() => {
              cancellation.clear()
              setCancelOpen(true)
            }}
          >
            {t(
              'Back to password confirmation',
              'Kembali ke konfirmasi kata sandi',
            )}
          </BackAction>
          <AuthHeading
            title={t(
              'Set up an authenticator app',
              'Atur aplikasi autentikator',
            )}
            description={t(
              'Scan the QR code with your authenticator app, or enter the setup key. Then verify the six-digit code.',
              'Pindai kode QR dengan aplikasi autentikator, atau masukkan kunci pengaturan. Kemudian verifikasi enam digit kode.',
            )}
          />
          <div className="grid items-center gap-5 rounded-xl border bg-muted/40 p-4 sm:grid-cols-[176px_minmax(0,1fr)]">
            <div className="mx-auto rounded-lg border bg-white p-3 w-44 max-w-full">
              <img
                className="block w-full aspect-square"
                src={setup.qr}
                alt={t(
                  'Authenticator setup QR code',
                  'Kode QR pengaturan autentikator',
                )}
              />
            </div>
            <div className="space-y-2 min-w-0">
              <p className="font-medium text-sm">
                {t('Manual setup key', 'Kunci pengaturan manual')}
              </p>
              <code className="block break-all select-all rounded-lg border bg-card p-3 text-sm">
                {setup.key}
              </code>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={copy.busy}
                onClick={() =>
                  void copy.run(async () => {
                    await copyText(setup.key)
                    setCopied(true)
                    notifyPortal({
                      operationId: 'auth.copy-setup-key',
                      title: t('Setup key copied', 'Kunci pengaturan disalin'),
                      variant: 'success',
                      dismissLabel: t(
                        'Dismiss notification',
                        'Tutup notifikasi',
                      ),
                    })
                  })
                }
              >
                <Copy aria-hidden="true" />
                {copied ? t('Copied', 'Disalin') : t('Copy key', 'Salin kunci')}
              </Button>
              <AuthOperationFeedback
                error={copy.error}
                operationId="auth.copy-setup-key"
              />
            </div>
          </div>
          <form onSubmit={verify} className="space-y-4">
            <AuthOperationFeedback
              error={action.error}
              operationId="auth.enable-totp"
              fieldHandled={!!codeError}
            />
            <ChallengeInput
              label={t('Verification code', 'Kode verifikasi')}
              format={{ length: 6, alphabet: 'digits' }}
              value={code}
              onChange={(value) => {
                setCode(value)
                action.clear()
              }}
              error={codeError}
              disabled={action.busy}
            />
            <WorkingButton
              type="submit"
              className="w-full"
              busy={action.busy}
              disabled={code.length !== 6}
            >
              {t('Verify code', 'Verifikasi kode')}
            </WorkingButton>
          </form>
          <AuthenticatorApps language={language} compact />
        </>
      )}
      {method === 'totp' && !setup && passkeysEligible && (
        <Button
          variant="outline"
          className="w-full"
          disabled={action.busy}
          onClick={() => {
            setMethod('passkey')
            action.clear()
          }}
        >
          <KeyRound aria-hidden="true" />
          {t('Use a passkey instead', 'Gunakan passkey sebagai gantinya')}
        </Button>
      )}
      <div className="border-t pt-3">
        <SignOutButton />
      </div>
      <TotpEnrollmentCancelDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onCancel={cancelSetup}
        busy={cancellation.busy}
        failed={!!cancellation.error}
        t={t}
      />
    </AuthLayout>
  )
}

export function RecoveryCodesPage() {
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const [codes, setCodes] = useState<string[] | null>(null)
  const [saved, setSaved] = useState(false)
  const [exported, setExported] = useState(false)
  const [checkingProof, setCheckingProof] = useState(true)
  const [cancelOpen, setCancelOpen] = useState(false)
  const cancellation = useAuthAction()
  function cancelSetup() {
    void cancellation.run(async () => {
      await cancelTotpEnrollment()
      setCancelOpen(false)
      setCodes(null)
      setSaved(false)
      setExported(false)
      await refresh()
    })
  }
  useEffect(() => {
    const abort = new AbortController()
    void getRecoveryCodes(abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) setCodes(result)
      })
      .catch(() => {
        // Password proof is required on a new/expired session; never cache codes.
      })
      .finally(() => {
        if (!abort.signal.aborted) setCheckingProof(false)
      })
    return () => abort.abort()
  }, [])

  function unlock(password: string) {
    void action.run(async () => {
      await confirmPassword(password)
      setCodes(await getRecoveryCodes())
    })
  }
  const recoveryReady = canAcknowledgeRecoveryCodes(
    codes?.length ?? 0,
    exported,
    saved,
  )
  function finish() {
    if (!recoveryReady) return
    void action.run(
      async () => {
        await acknowledgeRecoveryCodes()
        setCodes(null)
        setSaved(false)
        setExported(false)
        await refresh()
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 423) {
          setCodes(null)
          setSaved(false)
          setExported(false)
        }
      },
    )
  }
  return (
    <AuthLayout wide={codes ? 'recovery' : false}>
      {checkingProof ? (
        <div
          role="status"
          aria-label={t(
            'Checking password confirmation',
            'Memeriksa konfirmasi kata sandi',
          )}
          className="space-y-3"
        >
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !codes ? (
        <PasswordProof
          busy={action.busy}
          error={action.error}
          onSubmit={unlock}
          description={t(
            'Your authenticator is connected. Confirm your password to reveal and save your recovery codes and finish setup.',
            'Autentikator Anda terhubung. Konfirmasi kata sandi untuk melihat dan menyimpan kode pemulihan serta menyelesaikan pengaturan.',
          )}
        />
      ) : (
        <>
          <AuthHeading
            title={t('Save your recovery codes', 'Simpan kode pemulihan')}
            description={t(
              'Keep these codes in a secure place. Each code can be used once if you lose access to your authenticator app.',
              'Simpan kode ini di tempat yang aman. Setiap kode dapat digunakan sekali jika Anda kehilangan akses ke aplikasi autentikator.',
            )}
          />
          <RecoveryCodeStorage
            codes={codes}
            exported={exported}
            saved={saved}
            onExported={() => setExported(true)}
            onSavedChange={setSaved}
            t={t}
            disabled={action.busy}
          />
          <AuthError error={action.error} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto min-h-11"
              disabled={action.busy || cancellation.busy}
              onClick={() => {
                cancellation.clear()
                setCancelOpen(true)
              }}
            >
              {t('Cancel setup', 'Batalkan pengaturan')}
            </Button>
            <WorkingButton
              type="button"
              className="w-full sm:w-auto min-h-11"
              disabled={!recoveryReady || cancellation.busy}
              busy={action.busy}
              onClick={finish}
            >
              {t('Activate', 'Aktifkan')}
            </WorkingButton>
          </div>
        </>
      )}
      {!checkingProof && !codes && (
        <Button
          type="button"
          variant="outline"
          className="w-full min-h-11"
          disabled={action.busy || cancellation.busy}
          onClick={() => {
            cancellation.clear()
            setCancelOpen(true)
          }}
        >
          {t('Cancel setup', 'Batalkan pengaturan')}
        </Button>
      )}
      <div className="border-t pt-3">
        <SignOutButton />
      </div>
      <TotpEnrollmentCancelDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onCancel={cancelSetup}
        busy={cancellation.busy}
        failed={!!cancellation.error}
        t={t}
      />
    </AuthLayout>
  )
}
