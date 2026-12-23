import { useState } from 'react'
import { Copy, ShieldCheck, RefreshCw } from 'lucide-react'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { ChallengeInput } from '@/components/shared/challenge-input'
import {
  AuthError,
  PasswordField,
  useAuthAction,
  useAuthLanguage,
  useSessionRefresh,
  WorkingButton,
  browserPasskeysAvailable,
  verifyPasskey,
  PasskeyErrorNotice,
  confirmPassword,
  enableTotp,
  confirmTotp,
  getTotpQr,
  getTotpKey,
  getRecoveryCodes,
  acknowledgeRecoveryCodes,
  disableTotp,
  regenerateRecoveryCodes,
  safeQrSource,
} from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'

type Operation = 'enroll' | 'resume' | 'regenerate' | 'disable'
type Stage = 'start' | 'verify' | 'codes'
export function TotpSettings({
  enabled,
  pending,
  passwordEnabled,
  passkeyEnabled,
  canDisable = false,
  onChanged,
  initialOperation,
  onSetup,
  onClose,
}: {
  enabled: boolean
  pending: boolean
  passwordEnabled: boolean
  passkeyEnabled: boolean
  canDisable?: boolean
  onChanged: () => Promise<unknown>
  initialOperation?: 'enroll' | 'resume'
  onSetup?: () => void
  onClose?: () => void
}) {
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const copy = useAuthAction()
  const refresh = useSessionRefresh()
  const [operation, setOperation] = useState<Operation | null>(
    initialOperation ?? null,
  )
  const [stage, setStage] = useState<Stage>('start')
  const [proof, setProof] = useState(false)
  const [password, setPassword] = useState('')
  const [qr, setQr] = useState('')
  const [key, setKey] = useState('')
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const passkeyAvailable = passkeyEnabled && browserPasskeysAvailable()
  function clear() {
    setPassword('')
    setProof(false)
    setQr('')
    setKey('')
    setCode('')
    setCodes([])
    setSaved(false)
    setCopied(false)
    setStage('start')
    action.clear()
    copy.clear()
  }
  function open(next: Operation) {
    clear()
    setOperation(next)
  }
  function close() {
    if (!action.busy && stage !== 'codes') {
      setOperation(null)
      clear()
      void onChanged()
      onClose?.()
    }
  }
  function errorHandler(error: unknown) {
    if (error instanceof ApiHttpError && error.status === 423) {
      setProof(true)
      setPassword('')
    }
  }
  function submit(method?: 'password' | 'passkey') {
    if (!operation) return
    const current = operation
    void action.run(async () => {
      if (method === 'password') {
        await confirmPassword(password)
        setPassword('')
      } else if (method === 'passkey') await verifyPasskey('confirm')
      setProof(false)
      if (current === 'enroll' && stage === 'start') {
        await enableTotp()
        const [image, secret] = await Promise.all([getTotpQr(), getTotpKey()])
        setQr(safeQrSource(image.svg))
        setKey(secret)
        setStage('verify')
      } else if (current === 'enroll' && stage === 'verify') {
        await confirmTotp(code)
        setOperation('resume')
        setStage('start')
        setQr('')
        setKey('')
        setCode('')
        const values = await getRecoveryCodes()
        setCodes(values)
        setStage('codes')
      } else if (current === 'resume') {
        const values = await getRecoveryCodes()
        setCodes(values)
        setStage('codes')
      } else if (current === 'regenerate') {
        const values = await regenerateRecoveryCodes()
        setCodes(values)
        setStage('codes')
      } else if (current === 'disable') {
        await disableTotp()
        closeAfterMutation()
        await refresh()
        await onChanged()
      }
    }, errorHandler)
  }
  function closeAfterMutation() {
    setOperation(null)
    clear()
    onClose?.()
  }
  function finish(method?: 'password' | 'passkey') {
    if (!saved) return
    void action.run(async () => {
      if (method === 'password') await confirmPassword(password)
      else if (method === 'passkey') await verifyPasskey('confirm')
      if (operation === 'resume') await acknowledgeRecoveryCodes()
      closeAfterMutation()
      await onChanged()
      await refresh()
    }, errorHandler)
  }
  const title =
    operation === 'disable'
      ? t('Disable authenticator app?', 'Nonaktifkan aplikasi autentikator?')
      : operation === 'regenerate'
        ? t('Replace recovery codes?', 'Ganti kode pemulihan?')
        : operation === 'resume' || stage === 'codes'
          ? t('Save recovery codes', 'Simpan kode pemulihan')
          : t('Set up authenticator app', 'Siapkan aplikasi autentikator')
  const form = (
    <>
      {' '}
      <PasskeyErrorNotice error={action.error} />
      {action.error instanceof ApiHttpError && action.error.status === 409 && (
        <p className="text-sm text-muted-foreground">
          {t(
            'Another eligible sign-in factor is required.',
            'Diperlukan faktor masuk lain yang memenuhi syarat.',
          )}
        </p>
      )}
      {stage === 'verify' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 rounded-xl border p-3">
            <div className="mx-auto w-40 max-w-full bg-white rounded-lg p-2">
              <img
                src={qr}
                className="w-full aspect-square"
                alt={t('Authenticator QR code', 'Kode QR autentikator')}
              />
            </div>
            <div className="flex-1 min-w-[160px] space-y-2">
              <p className="text-sm text-muted-foreground">
                {t('Manual setup key', 'Kunci pengaturan manual')}
              </p>
              <code className="block break-all border rounded-md p-2 text-sm select-all">
                {key}
              </code>
            </div>
          </div>
          <ChallengeInput
            label={t('Verification code', 'Kode verifikasi')}
            value={code}
            onChange={setCode}
            format={{ length: 6, alphabet: 'digits' }}
            disabled={action.busy}
          />
        </div>
      )}
      {stage === 'codes' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-auto">
            {codes.map((value, index) => (
              <code
                className="rounded-md border p-2 text-sm break-all select-all text-center"
                key={index}
              >
                {value}
              </code>
            ))}
          </div>
          <Button
            variant="outline"
            disabled={copy.busy}
            onClick={() =>
              void copy.run(async () => {
                await navigator.clipboard.writeText(codes.join('\n'))
                setCopied(true)
              })
            }
          >
            <Copy aria-hidden="true" />
            {copied
              ? t('Copied', 'Disalin')
              : t('Copy recovery codes', 'Salin kode pemulihan')}
          </Button>
          <AuthError error={copy.error} />
          <div className="flex items-start gap-2">
            <Checkbox
              id="account-recovery-saved"
              checked={saved}
              onCheckedChange={(value) => setSaved(value === true)}
            />
            <Label htmlFor="account-recovery-saved">
              {t(
                'I have saved these recovery codes.',
                'Saya telah menyimpan kode pemulihan ini.',
              )}
            </Label>
          </div>
        </>
      )}
      {proof && passwordEnabled && (
        <PasswordField
          id="account-totp-proof"
          label={t('Confirm password', 'Konfirmasi kata sandi')}
          value={password}
          onChange={setPassword}
          disabled={action.busy}
        />
      )}
      {proof && passkeyAvailable && (
        <WorkingButton
          type="button"
          variant="outline"
          busy={action.busy}
          disabled={
            (stage === 'verify' && code.length !== 6) ||
            (stage === 'codes' && !saved)
          }
          onClick={() =>
            stage === 'codes' ? finish('passkey') : submit('passkey')
          }
        >
          {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
        </WorkingButton>
      )}
      <DialogFooter>
        {stage !== 'codes' && (
          <Button variant="outline" disabled={action.busy} onClick={close}>
            {t('Cancel', 'Batal')}
          </Button>
        )}
        {stage === 'codes' ? (
          <WorkingButton
            busy={action.busy}
            disabled={!saved || (proof && (!passwordEnabled || !password))}
            onClick={() => finish(proof ? 'password' : undefined)}
          >
            {t('Done', 'Selesai')}
          </WorkingButton>
        ) : (
          (!proof || passwordEnabled) && (
            <WorkingButton
              busy={action.busy}
              variant={operation === 'disable' ? 'destructive' : 'default'}
              disabled={
                (proof && !password) ||
                (stage === 'verify' && code.length !== 6)
              }
              onClick={() => submit(proof ? 'password' : undefined)}
            >
              {stage === 'verify'
                ? t('Verify and enable', 'Verifikasi dan aktifkan')
                : operation === 'disable'
                  ? t('Disable authenticator', 'Nonaktifkan autentikator')
                  : operation === 'regenerate'
                    ? t('Replace codes', 'Ganti kode')
                    : t('Continue', 'Lanjutkan')}
            </WorkingButton>
          )
        )}
      </DialogFooter>
    </>
  )
  if (initialOperation)
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              {t(
                'Connect a trusted authenticator and secure your recovery codes.',
                'Hubungkan autentikator terpercaya dan amankan kode pemulihan Anda.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">{form}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              {t('Before you continue', 'Sebelum melanjutkan')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              {t(
                'Use a trusted TOTP authenticator app to scan the setup QR code.',
                'Gunakan aplikasi autentikator TOTP terpercaya untuk memindai kode QR.',
              )}
            </p>
            <p>
              {t(
                'Enter the current six-digit code to verify setup.',
                'Masukkan enam digit kode saat ini untuk memverifikasi pengaturan.',
              )}
            </p>
            <p>
              {t(
                'Store your recovery codes somewhere safe. Each code can be used only once.',
                'Simpan kode pemulihan di tempat aman. Setiap kode hanya dapat digunakan sekali.',
              )}
            </p>
          </CardContent>
        </Card>
      </div>
    )
  return (
    <>
      <div className="flex flex-wrap gap-2 mt-3">
        {pending ? (
          <Button
            variant="outline"
            onClick={() => (onSetup ? onSetup() : open('resume'))}
          >
            {t('Finish recovery setup', 'Selesaikan pemulihan')}
          </Button>
        ) : !enabled ? (
          <Button
            variant="outline"
            onClick={() => (onSetup ? onSetup() : open('enroll'))}
          >
            <ShieldCheck aria-hidden="true" />
            {t('Set up authenticator', 'Siapkan autentikator')}
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => open('regenerate')}
            >
              <RefreshCw aria-hidden="true" />
              {t('Replace recovery codes', 'Ganti kode pemulihan')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canDisable}
              onClick={() => open('disable')}
            >
              {t('Disable', 'Nonaktifkan')}
            </Button>
            {!canDisable && (
              <p className="basis-full text-xs text-muted-foreground">
                {t(
                  'Keep one eligible factor. Register a passkey before disabling your authenticator.',
                  'Pertahankan satu faktor yang memenuhi syarat. Daftarkan passkey sebelum menonaktifkan autentikator.',
                )}
              </p>
            )}
          </>
        )}
      </div>
      <Dialog
        open={!!operation}
        onOpenChange={(value) => {
          if (!value) close()
        }}
      >
        <DialogContent
          showCloseButton={stage !== 'codes' && !action.busy}
          onEscapeKeyDown={(event) => {
            if (action.busy || stage === 'codes') event.preventDefault()
          }}
          onPointerDownOutside={(event) => {
            if (action.busy || stage === 'codes') event.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {stage === 'codes'
                ? t(
                    'Store these codes somewhere safe. Each code is single-use.',
                    'Simpan kode ini di tempat aman. Setiap kode hanya dapat digunakan sekali.',
                  )
                : operation === 'disable'
                  ? t(
                      'Disabling this factor requires another eligible sign-in method. You may need to sign in again.',
                      'Penonaktifan faktor memerlukan metode masuk yang memenuhi syarat lainnya. Anda mungkin perlu masuk kembali.',
                    )
                  : operation === 'regenerate'
                    ? t(
                        'Your previous recovery codes will stop working.',
                        'Kode pemulihan sebelumnya tidak akan berfungsi lagi.',
                      )
                    : t(
                        'Complete setup using a trusted device.',
                        'Selesaikan pengaturan menggunakan perangkat terpercaya.',
                      )}
            </DialogDescription>
          </DialogHeader>
          {form}
        </DialogContent>
      </Dialog>
    </>
  )
}
