import { useEffect, useState, type ReactNode } from 'react'
import {
  ShieldCheck,
  RefreshCw,
  KeyRound,
  CheckCircle2,
  LockKeyhole,
  ArrowRight,
  Maximize2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { AccountMethodRow } from './account-method-row'
import { RecoveryCodesReveal } from './recovery-codes-reveal'
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog'
import { notifyPortal } from '@/components/shared/notify-portal'
import { RecoveryCodeStorage } from '@/components/shared/recovery-code-storage'
import { TotpEnrollmentCancelDialog } from '@/components/shared/totp-enrollment-cancel-dialog'
import {
  canCompleteRecoveryEnrollment,
  canFinishRecoveryRotation,
} from '@/components/shared/recovery-code-storage-state'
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
  finishRecoveryCodeRotation,
  cancelRecoveryCodeRotation,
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
  onActivated,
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
  onClose?: () => void | Promise<void>
  onActivated?: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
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
  const [rotation, setRotation] = useState<{
    candidate_id: string
    expires_at: string
  } | null>(null)
  const [rotationUnavailable, setRotationUnavailable] = useState(false)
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
    {
      title: t('Confirm identity', 'Konfirmasi identitas'),
      short: t('Identity', 'Identitas'),
    },
    { title: t('Connect', 'Hubungkan'), short: t('Connect', 'Hubungkan') },
    {
      title: t('Recovery codes', 'Kode pemulihan'),
      short: t('Recovery', 'Pemulihan'),
    },
  ]

  useEffect(() => {
    if (!rotation || action.busy || cancellation.busy) return
    const timeout = window.setTimeout(
      () => {
        setRotation(null)
        setCodes([])
        setExported(false)
        setRotationUnavailable(true)
        setStage('start')
        setProof(true)
        setPassword('')
      },
      Math.max(0, Date.parse(rotation.expires_at) - Date.now()),
    )
    return () => window.clearTimeout(timeout)
  }, [rotation, action.busy, cancellation.busy])

  function clear() {
    setPassword('')
    setProof(false)
    setQr('')
    setKey('')
    setCode('')
    setCodes([])
    setRotation(null)
    setRotationUnavailable(false)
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
    if (operation === 'regenerate' && stage === 'codes' && rotation) {
      void cancellation.run(async () => {
        try {
          await cancelRecoveryCodeRotation(rotation.candidate_id)
        } catch (error) {
          if (!(error instanceof ApiHttpError) || error.status !== 409)
            throw error
          notifyPortal({
            operationId: 'account.totp.rotation-unavailable',
            title: t(
              'Replacement is no longer pending',
              'Penggantian tidak lagi tertunda',
            ),
            description: t(
              'Review current security settings before trying again.',
              'Tinjau pengaturan keamanan terbaru sebelum mencoba lagi.',
            ),
            variant: 'info',
          })
        }
        closeAfterMutation()
        await onChanged()
        await refresh()
      })
      return
    }
    if (stage !== 'codes' || operation === 'regenerate') {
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
    if (
      error instanceof ApiHttpError &&
      error.status === 409 &&
      operation === 'regenerate' &&
      stage === 'codes'
    ) {
      setRotation(null)
      setCodes([])
      setExported(false)
      setRotationUnavailable(true)
      setStage('start')
      setProof(true)
      setPassword('')
      return
    }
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
        const candidate = await regenerateRecoveryCodes()
        setRotation({
          candidate_id: candidate.candidate_id,
          expires_at: candidate.expires_at,
        })
        setRotationUnavailable(false)
        setExported(false)
        setCodes(candidate.codes)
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
  const recoveryReady =
    operation === 'regenerate'
      ? canFinishRecoveryRotation(
          codes.length,
          exported,
          rotation?.expires_at ?? null,
        )
      : canCompleteRecoveryEnrollment(codes.length, exported)
  function finish(method?: 'password' | 'passkey') {
    if (!recoveryReady || cancellation.busy) return
    void action.run(async () => {
      if (operation === 'regenerate') {
        if (!rotation) return
        await finishRecoveryCodeRotation(rotation.candidate_id)
      } else {
        if (method === 'password') await confirmPassword(password)
        else if (method === 'passkey') await verifyPasskey('confirm')
        if (operation === 'resume') await acknowledgeRecoveryCodes()
      }
      notifyPortal({
        operationId: 'account.totp.saved',
        title:
          operation === 'regenerate'
            ? t('Recovery codes replaced', 'Kode pemulihan diganti')
            : t('Recovery codes saved', 'Kode pemulihan disimpan'),
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
      if (initialOperation && operation === 'resume' && onActivated) {
        setCodes([])
        setExported(false)
        setPassword('')
        await onActivated()
        return
      }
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
  const formContent = (
    <>
      {rotationUnavailable && operation === 'regenerate' && (
        <Alert role="status">
          <AlertDescription>
            {t(
              'This replacement is no longer pending. Review your current security settings or confirm your identity to start again.',
              'Penggantian tidak lagi tertunda. Tinjau pengaturan keamanan terbaru atau konfirmasi identitas untuk memulai kembali.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {cancellation.error && operation === 'regenerate' && (
        <PasskeyErrorNotice error={cancellation.error} />
      )}{' '}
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
      {!rotationUnavailable &&
        action.error instanceof ApiHttpError &&
        action.error.status === 409 && (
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
          <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] items-center">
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
              <p className="text-sm text-muted-foreground">
                {t(
                  'Scan the QR code in your authenticator app, or use this setup key.',
                  'Pindai kode QR di aplikasi autentikator, atau gunakan kunci ini.',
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
          <div className="border-t pt-4">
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
        </div>
      )}
      {stage === 'codes' &&
        (operation === 'regenerate' ? (
          <RecoveryCodeStorage
            presentation="rotation"
            codes={codes}
            exported={exported}
            onExported={() => setExported(true)}
            t={t}
            disabled={action.busy || cancellation.busy}
          />
        ) : (
          <RecoveryCodeStorage
            presentation="enrollment"
            codes={codes}
            exported={exported}
            onExported={() => setExported(true)}
            t={t}
            disabled={action.busy || cancellation.busy}
          />
        ))}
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
    </>
  )
  const formActions = (
    <Footer className="account-action-row">
      {(stage !== 'codes' ||
        operation === 'resume' ||
        operation === 'regenerate') && (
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
            !recoveryReady ||
            cancellation.busy ||
            (proof && (!passwordEnabled || !password))
          }
          type={proof ? 'submit' : 'button'}
          form={proof ? 'account-totp-proof-form' : undefined}
          onClick={proof ? undefined : () => finish()}
        >
          {operation === 'resume'
            ? t('Activate', 'Aktifkan')
            : t('Finish', 'Selesai')}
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
  )
  if (initialOperation)
    return (
      <>
        <section className="min-w-0 space-y-5">
          <div className="space-y-2">
            <ol
              aria-label={t('Setup steps', 'Langkah pengaturan')}
              className="grid grid-cols-3 gap-2 sm:gap-3 border-b pb-4"
            >
              {setupSteps.map(({ title, short }, index) => (
                <li
                  key={title}
                  aria-label={title}
                  aria-current={index === currentStep ? 'step' : undefined}
                  className={
                    'min-w-0 flex flex-col items-center gap-1.5 sm:flex-row sm:gap-2 pb-2 border-b-2 ' +
                    (index === currentStep
                      ? 'border-sidebar-primary text-foreground'
                      : index < currentStep
                        ? 'border-transparent text-muted-foreground'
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
                      <span aria-hidden="true">{index + 1}</span>
                    )}
                  </span>
                  <span className="min-w-0 text-center sm:text-left text-xs sm:text-sm leading-tight font-medium break-words">
                    <span className="hidden sm:inline">{title}</span>
                    <span className="sm:hidden">{short}</span>
                  </span>
                </li>
              ))}
            </ol>
            <h3 className="text-lg font-semibold mt-3">
              {stage === 'verify'
                ? t('Connect your authenticator', 'Hubungkan autentikator')
                : stage === 'codes' || operation === 'resume'
                  ? t('Save recovery codes', 'Simpan kode pemulihan')
                  : proof
                    ? t('Confirm your identity', 'Konfirmasi identitas Anda')
                    : t('Connect your authenticator', 'Hubungkan autentikator')}
            </h3>
            <p className="text-sm text-muted-foreground">
              {stage === 'verify'
                ? t(
                    'Scan the generated QR code and enter the current verification code.',
                    'Pindai kode QR yang dibuat dan masukkan kode verifikasi terbaru.',
                  )
                : stage === 'codes' || operation === 'resume'
                  ? t(
                      'Each recovery code can be used once.',
                      'Setiap kode pemulihan hanya dapat digunakan sekali.',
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
            </p>
          </div>
          <div className="space-y-4">
            {formContent}
            {formActions}
          </div>
        </section>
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
      {enabled && !pending && (
        <AccountMethodRow
          icon={KeyRound}
          title={t('Recovery codes', 'Kode pemulihan')}
          description={t(
            'One-time backup codes if your authenticator becomes unavailable.',
            'Kode cadangan sekali pakai jika autentikator tidak tersedia.',
          )}
          status={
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
          }
          action={
            <>
              {passwordEnabled && !operation && (
                <RecoveryCodesReveal
                  key={recoveryCodesRemaining + ':' + recoveryCodesTotal}
                  available={true}
                  remaining={recoveryCodesRemaining}
                  total={recoveryCodesTotal}
                />
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => open('regenerate')}
              >
                <RefreshCw aria-hidden="true" />
                {t('Replace codes', 'Ganti kode')}
              </Button>
            </>
          }
        />
      )}
      <Dialog
        open={!!operation}
        onOpenChange={(value) => {
          if (!value) close()
        }}
      >
        <DialogContent
          size={
            operation === 'regenerate' && stage === 'codes'
              ? 'wide'
              : 'standard'
          }
          layout={
            operation === 'regenerate' && stage === 'codes'
              ? 'scroll'
              : 'default'
          }
          className={
            operation === 'regenerate' && stage === 'codes'
              ? 'portal-recovery-feedback-dialog max-w-[min(51.25rem,calc(100%_-_2rem))]'
              : undefined
          }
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
                ? operation === 'regenerate'
                  ? t(
                      'Copy or download the new codes before finishing.',
                      'Salin atau unduh kode baru sebelum menyelesaikan proses.',
                    )
                  : t(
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
                        'Confirm your identity to prepare new recovery codes. Your previous codes remain active until you select Finish.',
                        'Konfirmasi identitas untuk menyiapkan kode pemulihan baru. Kode sebelumnya tetap aktif hingga Anda memilih Selesai.',
                      )
                    : t(
                        'Complete setup using a trusted device.',
                        'Selesaikan pengaturan menggunakan perangkat terpercaya.',
                      )}
            </DialogDescription>
          </DialogHeader>
          {operation === 'regenerate' && stage === 'codes' ? (
            <DialogBody className="space-y-4">{formContent}</DialogBody>
          ) : (
            formContent
          )}
          {formActions}
        </DialogContent>
      </Dialog>
    </>
  )
}
