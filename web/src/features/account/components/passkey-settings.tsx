import { usePasskeySupport } from '@/features/auth/api/use-passkey-support'
import { useRef, useState, type FormEvent } from 'react'
import { KeyRound, Plus, Trash2 } from 'lucide-react'
import {
  WorkingButton,
  PasskeyErrorNotice,
  useAuthAction,
  useAuthLanguage,
  useAuthOptions,
  verifyPasskey,
  registerPasskey,
  confirmPassword,
  useSessionRefresh,
} from '@/features/auth'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardContent,
} from '@/components/ui/card'
import { notifyPortal } from '@/components/shared/notify-portal'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { ApiHttpError } from '@/services/api/client'
import { useAccountPasskeys } from '../api/account-queries'
import {
  removePasskey,
  useAlternativePasskeySignIn as convertLegacyPasskeyPurpose,
} from '../api/account-client'
import { AccountPending } from './account-layout'
import { AccountFactorProof } from './account-factor-proof'
import {
  resolveAccountProofMethod,
  type AccountProofMethod,
} from './account-factor-proof-state'
import type { AccountPasskey } from '@/services/api/generated/accountPasskey'

type Operation = { kind: 'add' } | { kind: 'remove'; target: AccountPasskey }
export function PasskeySettings({
  id,
  timezone,
  passwordEnabled,
  passkeyFactorRequired,
  canConvertPasskeyPurpose,
  onPurposeChanged,
}: {
  id: string
  timezone: string
  passwordEnabled: boolean
  passkeyFactorRequired: boolean
  canConvertPasskeyPurpose: boolean
  onPurposeChanged: () => Promise<unknown>
}) {
  const { t, language } = useAuthLanguage()
  const options = useAuthOptions()
  const devicePasskeysSupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const enabled = !options.isError && options.data?.passkeys_enabled === true
  const keys = useAccountPasskeys(id, enabled)
  const action = useAuthAction()
  const purposeAction = useAuthAction()
  const [purposeOpen, setPurposeOpen] = useState(false)
  const refresh = useSessionRefresh()
  const [operation, setOperation] = useState<Operation | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const [name, setName] = useState('')
  const [proof, setProof] = useState(false)
  const [password, setPassword] = useState('')
  const [preferredProof, setPreferredProof] =
    useState<AccountProofMethod>('password')
  const [devicePending, setDevicePending] = useState(false)
  const browser = devicePasskeysSupported
  const passkeyEligible =
    browser && !keys.isError && !!keys.data?.passkeys.length
  const proofMethod = resolveAccountProofMethod(
    preferredProof,
    passwordEnabled,
    passkeyEligible,
  )
  const invalidPassword =
    proof &&
    proofMethod === 'password' &&
    action.error instanceof ApiHttpError &&
    action.error.status === 422 &&
    action.error.validationFields.includes('password')
  if (
    !enabled ||
    (!browser && !keys.isError && keys.data?.passkeys.length === 0)
  )
    return null
  function reviewPurpose() {
    if (
      !purposeOpen ||
      !canConvertPasskeyPurpose ||
      !browser ||
      purposeAction.busy
    )
      return
    void purposeAction.run(async () => {
      await verifyPasskey('confirm')
      await convertLegacyPasskeyPurpose()
      await refresh()
      await onPurposeChanged()
      setPurposeOpen(false)
      notifyPortal({
        operationId: 'account.passkey.purpose',
        title: t(
          'Passkeys are now an alternative sign-in method',
          'Passkey sekarang menjadi metode masuk alternatif',
        ),
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    })
  }
  function reset() {
    setOperation(null)
    setPassword('')
    setName('')
    setProof(false)
    setPreferredProof('password')
    setDevicePending(false)
    action.clear()
  }
  function close() {
    if (!action.busy) {
      reset()
    }
  }
  function open(next: Operation, trigger: HTMLElement) {
    triggerRef.current = trigger
    reset()
    setOperation(next)
  }
  function submit(proofMethod?: 'password' | 'passkey') {
    if (
      !operation ||
      (proof && (!proofMethod || (proofMethod === 'password' && !password)))
    )
      return
    const selected = operation
    void action.run(
      async () => {
        if (proofMethod === 'password') {
          await confirmPassword(password)
          setPassword('')
        } else if (proofMethod === 'passkey') {
          setDevicePending(true)
          try {
            await verifyPasskey('confirm')
          } finally {
            setDevicePending(false)
          }
        }
        if (selected.kind === 'add') {
          setDevicePending(true)
          try {
            await registerPasskey(name.trim())
          } finally {
            setDevicePending(false)
          }
        } else await removePasskey(selected.target.id)
        notifyPortal({
          operationId: 'account.passkeys',
          title:
            selected.kind === 'add'
              ? t('Passkey registered', 'Passkey terdaftar')
              : t('Passkey removed', 'Passkey dihapus'),
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
        reset()
        await refresh()
        await keys.refetch()
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 423) {
          setProof(true)
          setPassword('')
          action.clear()
        }
      },
    )
  }
  function date(value: string) {
    return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(value))
  }
  const form = (
    <>
      {devicePending && (
        <p
          role="status"
          className="text-sm leading-relaxed text-muted-foreground"
        >
          {t(
            'Follow the device prompt when it appears. You can cancel in the prompt.',
            'Ikuti petunjuk perangkat saat muncul. Anda dapat membatalkan di perangkat.',
          )}
        </p>
      )}
      <PasskeyErrorNotice error={invalidPassword ? null : action.error} />
      {action.error instanceof ApiHttpError && action.error.status === 409 && (
        <p className="text-sm text-muted-foreground">
          {t(
            'You may need another eligible sign-in method before removing this passkey.',
            'Anda mungkin perlu metode masuk lain yang memenuhi syarat sebelum menghapus passkey ini.',
          )}
        </p>
      )}
      <form
        className="space-y-4"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          submit(proof ? (proofMethod ?? undefined) : undefined)
        }}
      >
        {operation?.kind === 'add' ? (
          <div className="space-y-2">
            <Label htmlFor="account-passkey-name">
              {t('Passkey name', 'Nama passkey')}
            </Label>
            <Input
              id="account-passkey-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder={t('e.g. My MacBook', 'mis. MacBook saya')}
              maxLength={255}
              disabled={action.busy}
            />
          </div>
        ) : (
          operation?.kind === 'remove' && (
            <p className="text-sm font-medium break-all">
              {operation.target.name}
            </p>
          )
        )}
        {proof && (
          <AccountFactorProof
            passwordAvailable={passwordEnabled}
            passkeyAvailable={passkeyEligible}
            method={proofMethod}
            onMethodChange={(method) => {
              setPreferredProof(method)
              setPassword('')
              action.clear()
            }}
            password={password}
            onPasswordChange={(value) => {
              setPassword(value)
              action.clear()
            }}
            passwordId="passkey-proof"
            passwordError={
              invalidPassword
                ? t(
                    'Current password is incorrect.',
                    'Kata sandi saat ini salah.',
                  )
                : undefined
            }
            busy={action.busy}
          />
        )}
        <DialogFooter className="account-action-row">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={action.busy}
            onClick={close}
          >
            {t('Cancel', 'Batal')}
          </Button>
          {(!proof || proofMethod) && (
            <WorkingButton
              type="submit"
              className="min-h-11"
              busy={action.busy}
              variant={operation?.kind === 'remove' ? 'destructive' : 'default'}
              disabled={
                (operation?.kind === 'add' && !name.trim()) ||
                (proof && proofMethod === 'password' && !password)
              }
            >
              {operation?.kind === 'add'
                ? t('Create passkey', 'Buat passkey')
                : t('Remove passkey', 'Hapus passkey')}
            </WorkingButton>
          )}
        </DialogFooter>
      </form>
    </>
  )
  return (
    <>
      <Card className="min-w-0">
        <CardHeader className="gap-x-3 gap-y-1.5 has-data-[slot=card-action]:grid-cols-[minmax(0,1fr)_auto]">
          <CardTitle className="col-start-1 row-start-1 min-w-0 self-center">
            {t('Passkeys', 'Passkey')}
          </CardTitle>
          {browser && keys.data && !keys.isError && (
            <CardAction className="col-start-2 row-span-1 row-start-1 self-center">
              <Button
                variant="outline"
                size="sm"
                className="h-11 min-h-11 sm:h-9 sm:min-h-9"
                onClick={(event) => open({ kind: 'add' }, event.currentTarget)}
              >
                <Plus aria-hidden="true" />
                {t('Add passkey', 'Tambah passkey')}
              </Button>
            </CardAction>
          )}
          <CardDescription className="col-span-full row-start-2 min-w-0 break-words">
            {t(
              'Use a passkey or your password to sign in. Required authentication policies still apply.',
              'Gunakan passkey atau kata sandi untuk masuk. Kebijakan autentikasi wajib tetap berlaku.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="@container/passkeys">
          {passkeyFactorRequired && (
            <div className="mb-3 space-y-2 rounded-lg border bg-muted/30 p-3">
              <p className="text-sm font-medium">
                {t('Choose how to sign in', 'Pilih cara masuk')}
              </p>
              <p className="text-sm text-muted-foreground">
                {canConvertPasskeyPurpose
                  ? t(
                      'Verify your passkey once to use your password or passkey when MFA is not required.',
                      'Verifikasi passkey sekali untuk menggunakan kata sandi atau passkey saat MFA tidak diwajibkan.',
                    )
                  : t(
                      'Your current security requirements still apply.',
                      'Persyaratan keamanan saat ini tetap berlaku.',
                    )}
              </p>
              {canConvertPasskeyPurpose && browser && (
                <Button
                  variant="outline"
                  className="account-action-control"
                  onClick={() => {
                    purposeAction.clear()
                    setPurposeOpen(true)
                  }}
                >
                  {t(
                    'Use password or passkey',
                    'Gunakan kata sandi atau passkey',
                  )}
                </Button>
              )}
            </div>
          )}
          {!keys.data || keys.isError ? (
            <AccountPending
              error={keys.error}
              retry={() => void keys.refetch()}
            />
          ) : keys.data.passkeys.length === 0 ? (
            <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-4">
              <span className="grid size-10 shrink-0 place-items-center bg-card rounded-lg">
                <KeyRound aria-hidden="true" />
              </span>
              <div>
                <p className="font-medium text-sm">
                  {t('No passkeys yet', 'Belum ada passkey')}
                </p>
                <p className="text-sm mt-1 text-muted-foreground">
                  {t(
                    'Register a passkey on a supported device to use it for sign in.',
                    'Daftarkan passkey pada perangkat yang mendukung untuk digunakan saat masuk.',
                  )}
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y">
              {keys.data.passkeys.map((key) => (
                <div
                  key={key.id}
                  className="grid min-w-0 items-center gap-2 py-3 first:pt-0 last:pb-0 @min-[340px]/passkeys:grid-cols-[minmax(0,1fr)_auto] @min-[340px]/passkeys:gap-3"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-10 rounded-xl bg-accent place-items-center shrink-0">
                      <KeyRound aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium break-words">{key.name}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {t('Added', 'Ditambahkan')}: {date(key.created_at)}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {t('Last used', 'Terakhir digunakan')}:{' '}
                        {key.last_used_at
                          ? date(key.last_used_at)
                          : t('Not yet used', 'Belum digunakan')}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11 min-h-11 justify-self-end sm:h-9 sm:min-h-9"
                    onClick={(event) =>
                      open({ kind: 'remove', target: key }, event.currentTarget)
                    }
                  >
                    <Trash2 aria-hidden="true" />
                    {t('Remove', 'Hapus')}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Dialog
        open={purposeOpen}
        onOpenChange={(open) => {
          if (!purposeAction.busy) setPurposeOpen(open)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t('Use password or passkey', 'Gunakan kata sandi atau passkey')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Verify once to use either method when MFA is not required. Your passkeys stay registered. Other devices will be signed out.',
                'Verifikasi sekali untuk menggunakan salah satu metode saat MFA tidak diwajibkan. Passkey tetap terdaftar. Perangkat lain akan dikeluarkan.',
              )}
            </DialogDescription>
          </DialogHeader>
          <PasskeyErrorNotice error={purposeAction.error} />
          <DialogFooter className="account-action-row">
            <Button
              variant="outline"
              className="min-h-11"
              disabled={purposeAction.busy}
              onClick={() => setPurposeOpen(false)}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <WorkingButton
              className="min-h-11"
              busy={purposeAction.busy}
              disabled={!canConvertPasskeyPurpose || !browser}
              onClick={reviewPurpose}
            >
              {t('Verify with passkey', 'Verifikasi dengan passkey')}
            </WorkingButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!operation}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            if (triggerRef.current?.isConnected) {
              event.preventDefault()
              triggerRef.current.focus()
            }
          }}
          onEscapeKeyDown={(event) => {
            if (action.busy) event.preventDefault()
          }}
          onPointerDownOutside={(event) => {
            if (action.busy) event.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {operation?.kind === 'add'
                ? t('Add passkey', 'Tambah passkey')
                : t('Remove this passkey?', 'Hapus passkey ini?')}
            </DialogTitle>
            <DialogDescription>
              {operation?.kind === 'add'
                ? t(
                    'Choose a recognizable name, then follow the security prompt on your device or password manager.',
                    'Pilih nama yang mudah dikenali, lalu ikuti petunjuk keamanan perangkat atau pengelola kata sandi.',
                  )
                : t(
                    'This device will no longer be able to sign in with the selected passkey. Other sign-in methods are unaffected.',
                    'Perangkat ini tidak lagi dapat masuk dengan passkey yang dipilih. Metode masuk lainnya tidak terpengaruh.',
                  )}
            </DialogDescription>
          </DialogHeader>
          {form}
        </DialogContent>
      </Dialog>
    </>
  )
}
