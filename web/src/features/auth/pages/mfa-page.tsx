import { useEffect, useState, type FormEvent } from 'react'
import { Copy, KeyRound } from 'lucide-react'
import { ChallengeInput } from '@/components/shared/challenge-input'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiHttpError } from '@/services/api/client'
import { AuthHeading, AuthLayout, BackAction } from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import { AuthError, WorkingButton } from '../components/auth-action'
import { useAuthAction } from '../components/auth-action-state'
import { PasswordField } from '../components/password-field'
import { SignOutButton } from '../components/sign-out-button'
import {
  acknowledgeRecoveryCodes,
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
      <AuthError
        error={error}
        invalid={t('Your password is incorrect.', 'Kata sandi Anda salah.')}
      />
      <PasswordField
        value={password}
        onChange={setPassword}
        disabled={busy}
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
  const { t } = useAuthLanguage()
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
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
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
          <BackAction disabled={action.busy} onClick={reset}>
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
                  })
                }
              >
                <Copy aria-hidden="true" />
                {copied ? t('Copied', 'Disalin') : t('Copy key', 'Salin kunci')}
              </Button>
              <AuthError error={copy.error} />
            </div>
          </div>
          <form onSubmit={verify} className="space-y-4">
            <AuthError
              error={action.error}
              invalid={t(
                'The verification code is invalid or expired.',
                'Kode verifikasi tidak valid atau kedaluwarsa.',
              )}
            />
            <ChallengeInput
              label={t('Verification code', 'Kode verifikasi')}
              format={{ length: 6, alphabet: 'digits' }}
              value={code}
              onChange={setCode}
              disabled={action.busy}
            />
            <WorkingButton
              type="submit"
              className="w-full"
              busy={action.busy}
              disabled={code.length !== 6}
            >
              {t('Verify and enable', 'Verifikasi dan aktifkan')}
            </WorkingButton>
          </form>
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
    </AuthLayout>
  )
}

export function RecoveryCodesPage() {
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const copy = useAuthAction()
  const refresh = useSessionRefresh()
  const [codes, setCodes] = useState<string[] | null>(null)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [checkingProof, setCheckingProof] = useState(true)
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
  function finish() {
    void action.run(
      async () => {
        await acknowledgeRecoveryCodes()
        setCodes(null)
        setSaved(false)
        await refresh()
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 423) {
          setCodes(null)
          setSaved(false)
        }
      },
    )
  }
  function download() {
    if (!codes) return
    const blob = new Blob([codes.join('\n') + '\n'], {
      type: 'text/plain;charset=utf-8',
    })
    const objectUrl = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = 'portal-recovery-codes.txt'
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }
  return (
    <AuthLayout wide={!!codes}>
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
            'Your authenticator is enabled. Confirm your password to securely reveal and save the recovery codes.',
            'Autentikator telah diaktifkan. Konfirmasi kata sandi untuk melihat dan menyimpan kode pemulihan dengan aman.',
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
          <ul
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-xl border bg-muted/40 p-3"
            aria-label={t('Recovery codes', 'Kode pemulihan')}
          >
            {codes.map((code, index) => (
              <li
                key={index}
                className="break-all rounded-md border bg-card p-2 text-center font-mono text-sm select-all"
              >
                {code}
              </li>
            ))}
          </ul>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              variant="outline"
              type="button"
              onClick={() =>
                void copy.run(async () => {
                  await copyText(codes.join('\n'))
                  setCopied(true)
                })
              }
              disabled={copy.busy}
            >
              <Copy aria-hidden="true" />
              {copied ? t('Copied', 'Disalin') : t('Copy codes', 'Salin kode')}
            </Button>
            <Button variant="outline" type="button" onClick={download}>
              {t('Download codes', 'Unduh kode')}
            </Button>
          </div>
          <AuthError error={copy.error} />
          <Alert>
            <AlertDescription>
              {t(
                'Never share these codes. Store them outside this device if possible.',
                'Jangan bagikan kode ini. Jika memungkinkan, simpan di luar perangkat ini.',
              )}
            </AlertDescription>
          </Alert>
          <div className="flex items-center gap-3 min-h-11">
            <Checkbox
              id="recovery-saved"
              checked={saved}
              onCheckedChange={(value) => setSaved(value === true)}
            />
            <Label htmlFor="recovery-saved" className="leading-relaxed">
              {t(
                'I have saved my recovery codes securely.',
                'Saya telah menyimpan kode pemulihan dengan aman.',
              )}
            </Label>
          </div>
          <AuthError error={action.error} />
          <WorkingButton
            type="button"
            className="w-full"
            disabled={!saved}
            busy={action.busy}
            onClick={finish}
          >
            {t('Continue to workspace', 'Lanjutkan ke ruang kerja')}
          </WorkingButton>
        </>
      )}
      <div className="border-t pt-3">
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}
