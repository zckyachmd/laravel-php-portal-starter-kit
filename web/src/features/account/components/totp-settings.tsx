import { useState, type ReactNode } from 'react'
import {
  ShieldCheck,
  RefreshCw,
  KeyRound,
  ScanLine,
  CheckCircle2,
  LockKeyhole,
  ArrowRight,
  Maximize2,
} from 'lucide-react'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { AccountMethodRow } from './account-method-row'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog'
import { AuthenticatorApps } from '@/components/shared/authenticator-apps'
import { notifyPortal } from '@/components/shared/notify-portal'
import { RecoveryCodeStorage } from '@/components/shared/recovery-code-storage'
import { TotpEnrollmentCancelDialog } from '@/components/shared/totp-enrollment-cancel-dialog'
import { canAcknowledgeRecoveryCodes } from '@/components/shared/recovery-code-storage-state'
import { ChallengeInput } from '@/components/shared/challenge-input'
import {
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
  cancelTotpEnrollment,
  disableTotp,
  regenerateRecoveryCodes,
  safeQrSource,
} from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'

import {
  type TotpOperation as Operation,
  requiresDirectTotpProof,
} from './totp-operation'
type Stage = 'start' | 'verify' | 'codes'

function SetupFooter({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={'account-action-row mt-2 border-t pt-4 ' + className}>
      {children}
    </div>
  )
}

export function TotpSettings({
  enabled,
  pending,
  passwordEnabled,
  passkeyEnabled,
  canDisable = false,
  recoveryCodesRemaining = null,
  recoveryCodesTotal = null,
  disableRequiresPasskeyConfirmation = false,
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
  recoveryCodesRemaining?: number | null
  recoveryCodesTotal?: number | null
  disableRequiresPasskeyConfirmation?: boolean
  onChanged: () => Promise<unknown>
  initialOperation?: 'enroll' | 'resume'
  onSetup?: () => void
  onClose?: () => void
}) {
  const { t, language } = useAuthLanguage()
  const action = useAuthAction()
  const copy = useAuthAction()
  const refresh = useSessionRefresh()
  const [operation, setOperation] = useState<Operation | null>(
    initialOperation ?? null,
  )
  const [stage, setStage] = useState<Stage>('start')
  const [proof, setProof] = useState(initialOperation === 'enroll')
  const [password, setPassword] = useState('')
  const [qr, setQr] = useState('')
  const [key, setKey] = useState('')
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const [exported, setExported] = useState(false)
  const [draftStarted, setDraftStarted] = useState(
    initialOperation === 'resume',
  )
  const [cancelOpen, setCancelOpen] = useState(false)
  const cancellation = useAuthAction()
  const invalidCode =
    stage === 'verify' &&
    action.error instanceof ApiHttpError &&
    action.error.status === 422 &&
    (action.error.validationFields.includes('code') ||
      action.error.validationFields.length === 0)
  const passkeyAvailable = passkeyEnabled && browserPasskeysAvailable()
  const invalidProof =
    proof &&
    action.error instanceof ApiHttpError &&
    action.error.status === 422 &&
    action.error.validationFields.includes('password')
  const Footer = initialOperation ? SetupFooter : DialogFooter
  const currentStep =
    stage === 'codes' || operation === 'resume' ? 2 : stage === 'verify' ? 1 : 0
  const setupSteps = [
    { title: t('Confirm identity', 'Konfirmasi identitas'), icon: LockKeyhole },
    { title: t('Connect', 'Hubungkan'), icon: ScanLine },
    { title: t('Recovery codes', 'Kode pemulihan'), icon: KeyRound },
  ]

  function clear() {
    setPassword('')
    setProof(false)
    setQr('')
    setKey('')
    setCode('')
    setCodes([])
    setSaved(false)
    setExported(false)
    setDraftStarted(false)
    setStage('start')
    action.clear()
    copy.clear()
  }
  function open(next: Operation) {
    clear()
    setOperation(next)
    setProof(requiresDirectTotpProof(next))
  }
  function close() {
    if (action.busy || cancellation.busy) return
    if ((operation === 'enroll' || operation === 'resume') && draftStarted) {
      cancellation.clear()
      setCancelOpen(true)
      return
    }
    if (stage !== 'codes') {
      setOperation(null)
      clear()
      void onChanged()
      onClose?.()
    }
  }
  function cancelSetup() {
    void cancellation.run(async () => {
      await cancelTotpEnrollment()
      setCancelOpen(false)
      closeAfterMutation()
      await refresh()
      await onChanged()
    })
  }
  const cancelDialog = (
    <TotpEnrollmentCancelDialog
      open={cancelOpen}
      onOpenChange={setCancelOpen}
      onCancel={cancelSetup}
      busy={cancellation.busy}
      failed={!!cancellation.error}
      t={t}
    />
  )
  function errorHandler(error: unknown) {
    if (error instanceof ApiHttpError && error.status === 423) {
      setProof(true)
      setPassword('')
    }
  }
  function submit(method?: 'password' | 'passkey') {
    if (!operation) return
    const current = operation
    if (stage === 'start' && requiresDirectTotpProof(current) && !method) return
    void action.run(async () => {
      if (method === 'password') {
        await confirmPassword(password)
        setPassword('')
      } else if (method === 'passkey') await verifyPasskey('confirm')
      if (current === 'enroll' && stage === 'start') {
        await enableTotp()
        setDraftStarted(true)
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
        notifyPortal({
          operationId: 'account.totp.disable',
          title: t('Authenticator disabled', 'Autentikator dinonaktifkan'),
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
        closeAfterMutation()
        await refresh()
        await onChanged()
      }
      setProof(false)
    }, errorHandler)
  }
  function closeAfterMutation() {
    setOperation(null)
    clear()
    onClose?.()
  }
  const recoveryReady = canAcknowledgeRecoveryCodes(
    codes.length,
    exported,
    saved,
  )
  function finish(method?: 'password' | 'passkey') {
    if (!recoveryReady) return
    void action.run(async () => {
      if (method === 'password') await confirmPassword(password)
      else if (method === 'passkey') await verifyPasskey('confirm')
      if (operation === 'resume') await acknowledgeRecoveryCodes()
      notifyPortal({
        operationId: 'account.totp.saved',
        title: t('Recovery codes saved', 'Kode pemulihan disimpan'),
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
      closeAfterMutation()
      await onChanged()
      await refresh()
    }, errorHandler)
  }
  const title =
    stage === 'codes' || operation === 'resume'
      ? t('Save recovery codes', 'Simpan kode pemulihan')
      : operation === 'disable'
        ? t('Disable authenticator app?', 'Nonaktifkan aplikasi autentikator?')
        : operation === 'regenerate'
          ? t('Replace recovery codes?', 'Ganti kode pemulihan?')
          : t('Set up authenticator app', 'Siapkan aplikasi autentikator')
  const form = (
    <>
      {' '}
      <PasskeyErrorNotice
        error={
          invalidCode ||
          invalidProof ||
          (action.error instanceof ApiHttpError &&
            (action.error.status === 409 ||
              (proof && action.error.status === 423)))
            ? null
            : action.error
        }
      />
      {action.error instanceof ApiHttpError && action.error.status === 409 && (
        <Alert role="alert">
          <AlertDescription>
            {t(
              'Your authentication settings have changed. Close this dialog and review the latest settings before trying again.',
              'Pengaturan autentikasi telah berubah. Tutup dialog dan tinjau pengaturan terbaru sebelum mencoba lagi.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {initialOperation &&
        stage === 'start' &&
        (operation === 'resume' ? (
          <Alert
            role="status"
            className="rounded-lg bg-success-surface text-success border-success/20 p-4"
          >
            <CheckCircle2 aria-hidden="true" />
            <AlertTitle>
              {t('Authenticator connected', 'Autentikator terhubung')}
            </AlertTitle>
            <AlertDescription className="text-success">
              {t(
                'Finish setup by retrieving and securely storing your one-time recovery codes. Never share these codes.',
                'Selesaikan pengaturan dengan mengambil dan menyimpan kode pemulihan sekali pakai secara aman. Jangan bagikan kode ini.',
              )}
            </AlertDescription>
          </Alert>
        ) : null)}
      {stage === 'verify' && (
        <div className="space-y-5">
          <div className="flex gap-2 items-start">
            <span className="grid size-6 shrink-0 rounded-full place-items-center bg-muted text-xs font-medium">
              1
            </span>
            <div>
              <p className="font-medium">
                {t('Scan the QR code', 'Pindai kode QR')}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {t(
                  'Open your authenticator app and add a new account.',
                  'Buka aplikasi autentikator dan tambahkan akun baru.',
                )}
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] items-center rounded-xl border p-4">
            <Dialog>
              <DialogTrigger asChild>
                <button
                  type="button"
                  aria-label={t(
                    'Enlarge authenticator QR code',
                    'Perbesar kode QR autentikator',
                  )}
                  className="group mx-auto w-40 sm:w-44 max-w-full min-w-0 rounded-lg border bg-white p-2 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <img src={qr} className="w-full aspect-square" alt="" />
                  <span className="flex items-center justify-center gap-1.5 text-xs text-slate-700 mt-1 pt-2 border-t border-slate-200">
                    <Maximize2 aria-hidden="true" className="size-3.5" />
                    {t('Enlarge QR code', 'Perbesar kode QR')}
                  </span>
                </button>
              </DialogTrigger>
              <DialogContent size="standard" showCloseButton={false}>
                <DialogHeader>
                  <DialogTitle>
                    {t('Authenticator QR code', 'Kode QR autentikator')}
                  </DialogTitle>
                  <DialogDescription>
                    {t(
                      'Scan this code with your authenticator app. Keep it private.',
                      'Pindai kode ini dengan aplikasi autentikator. Jaga kerahasiaannya.',
                    )}
                  </DialogDescription>
                </DialogHeader>
                <div className="mx-auto w-full max-w-[22rem] rounded-lg border bg-white p-3">
                  <img
                    src={qr}
                    className="w-full aspect-square"
                    alt={t('Authenticator QR code', 'Kode QR autentikator')}
                  />
                </div>
                <DialogFooter className="account-action-row">
                  <DialogClose asChild>
                    <Button variant="outline">{t('Close', 'Tutup')}</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-medium">
                {t(
                  'Cannot scan? Enter this key',
                  'Tidak dapat memindai? Masukkan kunci ini',
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 min-w-0 break-all border rounded-md p-2 text-sm select-all bg-muted">
                  {key}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  className="account-action-control"
                  disabled={copy.busy}
                  onClick={() =>
                    void copy.run(
                      async () => {
                        await navigator.clipboard.writeText(key)
                        notifyPortal({
                          operationId: 'account.totp.copy-key',
                          title: t(
                            'Setup key copied',
                            'Kunci pengaturan disalin',
                          ),
                          variant: 'success',
                          dismissLabel: t(
                            'Dismiss notification',
                            'Tutup notifikasi',
                          ),
                        })
                      },
                      () =>
                        notifyPortal({
                          operationId: 'account.totp.copy-key',
                          title: t('Could not copy key', 'Kunci gagal disalin'),
                          variant: 'error',
                          dismissLabel: t(
                            'Dismiss notification',
                            'Tutup notifikasi',
                          ),
                        }),
                    )
                  }
                >
                  {t('Copy', 'Salin')}
                </Button>
              </div>
            </div>
          </div>
          <div className="flex gap-2 items-start border-t pt-4">
            <span className="grid size-6 shrink-0 rounded-full place-items-center bg-muted text-xs font-medium">
              2
            </span>
            <div>
              <p className="font-medium">
                {t('Verify your code', 'Verifikasi kode Anda')}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {t(
                  'Enter the current 6-digit code from your app.',
                  'Masukkan kode enam digit terbaru dari aplikasi Anda.',
                )}
              </p>
            </div>
          </div>
          <ChallengeInput
            label={t('Verification code', 'Kode verifikasi')}
            value={code}
            onChange={(next) => {
              setCode(next)
              action.clear()
            }}
            error={
              invalidCode
                ? t(
                    'Enter a valid current code. Wait for the next code and try again.',
                    'Masukkan kode terbaru yang valid. Tunggu kode berikutnya lalu coba lagi.',
                  )
                : undefined
            }
            format={{ length: 6, alphabet: 'digits' }}
            disabled={action.busy}
          />
        </div>
      )}
      {stage === 'codes' && (
        <RecoveryCodeStorage
          codes={codes}
          exported={exported}
          saved={saved}
          onExported={() => setExported(true)}
          onSavedChange={setSaved}
          t={t}
          disabled={action.busy}
          wide={!!initialOperation}
        />
      )}
      {proof &&
        (!(
          stage === 'start' &&
          (operation === 'enroll' ||
            operation === 'regenerate' ||
            operation === 'disable')
        ) ||
          (!passwordEnabled && !passkeyAvailable)) && (
          <Alert
            role="status"
            className="rounded-lg bg-accent/50 text-accent-foreground p-3"
          >
            <LockKeyhole aria-hidden="true" />
            <AlertTitle>
              {t('Confirm your identity', 'Konfirmasi identitas Anda')}
            </AlertTitle>
            <AlertDescription className="text-accent-foreground">
              {passwordEnabled || passkeyAvailable
                ? t(
                    'A recent verification is required for this action.',
                    'Verifikasi terbaru diperlukan untuk tindakan ini.',
                  )
                : t(
                    'An eligible verification method is not available in this browser.',
                    'Metode verifikasi yang memenuhi syarat tidak tersedia di browser ini.',
                  )}
            </AlertDescription>
          </Alert>
        )}
      {proof && passwordEnabled && (
        <form
          id="account-totp-proof-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (
              !password ||
              action.busy ||
              invalidProof ||
              (stage === 'verify' && code.length !== 6) ||
              (stage === 'codes' && !recoveryReady)
            )
              return
            if (stage === 'codes') finish('password')
            else submit('password')
          }}
        >
          <PasswordField
            id="account-totp-proof"
            label={t('Confirm password', 'Konfirmasi kata sandi')}
            value={password}
            onChange={(value) => {
              setPassword(value)
              action.clear()
            }}
            error={
              invalidProof
                ? t(
                    'Current password is incorrect.',
                    'Kata sandi saat ini salah.',
                  )
                : undefined
            }
            disabled={action.busy}
          />
        </form>
      )}
      {proof && passkeyAvailable && (
        <WorkingButton
          type="button"
          variant="outline"
          className="account-action-control w-full sm:w-auto"
          busy={action.busy}
          disabled={
            (stage === 'verify' && code.length !== 6) ||
            (stage === 'codes' && !recoveryReady)
          }
          onClick={() =>
            stage === 'codes' ? finish('passkey') : submit('passkey')
          }
        >
          {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
        </WorkingButton>
      )}
      <Footer className="account-action-row">
        {(stage !== 'codes' || operation === 'resume') && (
          <Button
            variant="outline"
            disabled={action.busy || cancellation.busy}
            onClick={close}
          >
            {t('Cancel', 'Batal')}
          </Button>
        )}
        {stage === 'codes' ? (
          <WorkingButton
            busy={action.busy}
            disabled={
              !recoveryReady || (proof && (!passwordEnabled || !password))
            }
            type={proof ? 'submit' : 'button'}
            form={proof ? 'account-totp-proof-form' : undefined}
            onClick={proof ? undefined : () => finish()}
          >
            {operation === 'resume'
              ? t('Activate', 'Aktifkan')
              : t('Done', 'Selesai')}
          </WorkingButton>
        ) : (
          (!proof || passwordEnabled) && (
            <WorkingButton
              busy={action.busy}
              variant={operation === 'disable' ? 'destructive' : 'default'}
              disabled={
                (proof && (!password || invalidProof)) ||
                (stage === 'verify' && code.length !== 6)
              }
              type={proof ? 'submit' : 'button'}
              form={proof ? 'account-totp-proof-form' : undefined}
              onClick={proof ? undefined : () => submit()}
            >
              {stage === 'verify'
                ? t('Verify code', 'Verifikasi kode')
                : operation === 'disable'
                  ? t('Disable authenticator', 'Nonaktifkan autentikator')
                  : operation === 'regenerate'
                    ? t('Replace codes', 'Ganti kode')
                    : operation === 'resume'
                      ? t('View recovery codes', 'Lihat kode pemulihan')
                      : proof
                        ? t('Confirm password', 'Konfirmasi kata sandi')
                        : t('Connect authenticator', 'Hubungkan autentikator')}
              {stage === 'start' && operation === 'enroll' && (
                <ArrowRight aria-hidden="true" />
              )}
            </WorkingButton>
          )
        )}
      </Footer>
    </>
  )
  if (initialOperation)
    return (
      <>
        <div
          className={
            'grid gap-4 items-start ' +
            (stage === 'codes' || operation === 'resume'
              ? 'w-full'
              : 'lg:grid-cols-[minmax(0,1.55fr)_minmax(260px,1fr)]')
          }
        >
          <Card className="min-w-0">
            <CardHeader>
              <ol
                aria-label={t('Setup steps', 'Langkah pengaturan')}
                className="grid grid-cols-3 gap-2 sm:gap-3 border-b pb-4"
              >
                {setupSteps.map(({ title, icon: Icon }, index) => (
                  <li
                    key={title}
                    aria-current={index === currentStep ? 'step' : undefined}
                    className={
                      'min-w-0 flex flex-col items-center gap-1.5 sm:flex-row sm:gap-2 pb-2 border-b-2 ' +
                      (index === currentStep
                        ? 'border-sidebar-primary text-foreground'
                        : index < currentStep
                          ? 'border-success/70 text-success'
                          : 'border-transparent text-muted-foreground')
                    }
                  >
                    <span
                      className={
                        'grid size-7 shrink-0 place-items-center rounded-full text-xs ' +
                        (index === currentStep
                          ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                          : index < currentStep
                            ? 'bg-success-surface text-success'
                            : 'bg-muted')
                      }
                    >
                      {index < currentStep ? (
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                      ) : (
                        <Icon className="size-4" aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0 text-center sm:text-left text-xs sm:text-sm leading-tight font-medium break-words">
                      {title}
                    </span>
                  </li>
                ))}
              </ol>
              <CardTitle className="text-lg mt-3">
                {stage === 'verify'
                  ? t('Connect your authenticator', 'Hubungkan autentikator')
                  : stage === 'codes' || operation === 'resume'
                    ? t('Save recovery codes', 'Simpan kode pemulihan')
                    : proof
                      ? t('Confirm your identity', 'Konfirmasi identitas Anda')
                      : t(
                          'Connect your authenticator',
                          'Hubungkan autentikator',
                        )}
              </CardTitle>
              <CardDescription>
                {stage === 'verify'
                  ? t(
                      'Scan the generated QR code and enter the current verification code.',
                      'Pindai kode QR yang dibuat dan masukkan kode verifikasi terbaru.',
                    )
                  : stage === 'codes' || operation === 'resume'
                    ? t(
                        'Keep recovery codes safe to complete setup.',
                        'Simpan kode pemulihan dengan aman untuk menyelesaikan pengaturan.',
                      )
                    : proof
                      ? t(
                          'Verify your identity before generating the QR code.',
                          'Verifikasi identitas sebelum membuat kode QR.',
                        )
                      : t(
                          'Generate a QR code to connect your authenticator.',
                          'Buat kode QR untuk menghubungkan autentikator.',
                        )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">{form}</CardContent>
          </Card>
          {stage !== 'codes' && operation !== 'resume' && (
            <AuthenticatorApps
              compact
              language={language}
              id="account-authenticator-apps"
              showRecoveryHint={false}
            />
          )}
        </div>
        {cancelDialog}
      </>
    )

  return (
    <>
      {cancelDialog}
      <AccountMethodRow
        icon={ShieldCheck}
        title={t('Authenticator app', 'Aplikasi autentikator')}
        description={
          pending
            ? t(
                'Finish saving the recovery codes to complete enrollment.',
                'Selesaikan penyimpanan kode pemulihan untuk menuntaskan pendaftaran.',
              )
            : enabled
              ? t(
                  'Use six-digit verification codes from your authenticator.',
                  'Gunakan kode verifikasi enam digit dari autentikator Anda.',
                )
              : t(
                  'Add a second verification step with a compatible TOTP app.',
                  'Tambahkan langkah verifikasi kedua melalui aplikasi TOTP yang kompatibel.',
                )
        }
        status={
          <Badge
            variant="outline"
            className={
              pending
                ? 'bg-warning-surface text-warning'
                : enabled
                  ? 'bg-success-surface text-success'
                  : undefined
            }
          >
            {pending
              ? t('Setup pending', 'Pengaturan tertunda')
              : enabled
                ? t('Enrolled', 'Terdaftar')
                : t('Not enrolled', 'Belum terdaftar')}
          </Badge>
        }
        action={
          pending ? (
            <Button
              size="sm"
              onClick={() => (onSetup ? onSetup() : open('resume'))}
            >
              {t('Finish setup', 'Selesaikan pengaturan')}
            </Button>
          ) : !enabled ? (
            <Button
              size="sm"
              onClick={() => (onSetup ? onSetup() : open('enroll'))}
            >
              {t('Set up authenticator', 'Siapkan autentikator')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={!canDisable}
              onClick={() => open('disable')}
            >
              {t('Disable', 'Nonaktifkan')}
            </Button>
          )
        }
      >
        {enabled && !pending && !canDisable && (
          <p className="text-xs text-muted-foreground">
            {t(
              'The last eligible factor cannot be removed. Another eligible sign-in method is required.',
              'Faktor terakhir yang memenuhi syarat tidak dapat dihapus. Metode masuk lain yang memenuhi syarat diperlukan.',
            )}
          </p>
        )}
      </AccountMethodRow>
      <AccountMethodRow
        icon={KeyRound}
        title={t('Recovery codes', 'Kode pemulihan')}
        description={
          enabled && !pending
            ? t(
                'One-time backup codes if your authenticator becomes unavailable.',
                'Kode cadangan sekali pakai jika autentikator tidak tersedia.',
              )
            : t(
                'Available when authenticator setup is complete.',
                'Tersedia setelah pengaturan autentikator selesai.',
              )
        }
        status={
          enabled && !pending ? (
            recoveryCodesRemaining === null ? undefined : (
              <Badge
                variant="outline"
                className={
                  recoveryCodesRemaining === 0
                    ? 'bg-warning-surface text-warning tabular-nums'
                    : 'tabular-nums'
                }
              >
                {recoveryCodesTotal === null
                  ? t(
                      `${recoveryCodesRemaining} unused`,
                      `${recoveryCodesRemaining} tersisa`,
                    )
                  : t(
                      `${recoveryCodesRemaining}/${recoveryCodesTotal} unused`,
                      `${recoveryCodesRemaining}/${recoveryCodesTotal} tersisa`,
                    )}
              </Badge>
            )
          ) : (
            <Badge variant="outline">
              {t('Setup required', 'Perlu pengaturan')}
            </Badge>
          )
        }
        action={
          enabled && !pending ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => open('regenerate')}
            >
              <RefreshCw aria-hidden="true" />
              {t('Replace codes', 'Ganti kode')}
            </Button>
          ) : undefined
        }
      />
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
                  ? disableRequiresPasskeyConfirmation
                    ? t(
                        'Your recovery codes become invalid and other devices sign out. Confirm with your passkey now or verify it afterward to continue on this device.',
                        'Kode pemulihan tidak akan berlaku dan sesi perangkat lain akan berakhir. Konfirmasi dengan passkey sekarang atau verifikasi setelahnya untuk melanjutkan pada perangkat ini.',
                      )
                    : t(
                        'Your recovery codes become invalid and other devices sign out. This device stays signed in.',
                        'Kode pemulihan tidak akan berlaku dan sesi perangkat lain akan berakhir. Perangkat ini tetap masuk.',
                      )
                  : operation === 'regenerate'
                    ? t(
                        'Confirm your identity to replace your recovery codes. Your previous codes will stop working.',
                        'Konfirmasi identitas untuk mengganti kode pemulihan. Kode sebelumnya tidak akan berlaku lagi.',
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
