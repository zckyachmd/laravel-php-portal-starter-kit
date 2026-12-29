import { usePasskeySupport } from '@/features/auth/api/use-passkey-support'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Fingerprint, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAccountSecurity, useAccountPasskeys } from '@/features/account'
import {
  AuthError,
  WorkingButton,
  PasswordField,
  PasskeyErrorNotice,
  confirmPassword,
  verifyPasskey,
  useAuthAction,
  useAuthLanguage,
  useAuthOptions,
} from '@/features/auth'
export function AccessProofDialog({
  accountId,
  title,
  description,
  summary,
  actionLabel,
  destructive = false,
  authorityReady = true,
  onClose,
  onCommit,
  onError,
}: {
  accountId: string
  title: string
  description: string
  summary: ReactNode
  actionLabel: string
  destructive?: boolean
  authorityReady?: boolean
  onClose: () => void
  onCommit: () => Promise<void>
  onError: (error: unknown) => void
}) {
  const { t } = useAuthLanguage(),
    [password, setPassword] = useState(''),
    [method, setMethod] = useState<'password' | 'passkey'>('password'),
    action = useAuthAction()
  const formId = useId()
  const ready = useRef(authorityReady)
  useLayoutEffect(() => {
    ready.current = authorityReady
    return () => {
      ready.current = false
    }
  }, [authorityReady])
  const options = useAuthOptions(),
    security = useAccountSecurity(accountId),
    passkeys = useAccountPasskeys(
      accountId,
      !options.isError && options.data?.passkeys_enabled === true,
    )
  const passwordEligible =
    security.data?.password_enabled === true && !security.isError
  const devicePasskeysSupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const passkeyEligible =
    !passkeys.isError &&
    options.data?.passkeys_enabled === true &&
    !!passkeys.data?.passkeys.length &&
    devicePasskeysSupported
  const activeMethod =
    passwordEligible && passkeyEligible
      ? method
      : passwordEligible
        ? 'password'
        : 'passkey'
  const methodReady =
    activeMethod === 'password'
      ? passwordEligible && !!password
      : passkeyEligible
  function close() {
    if (action.busy) return
    setPassword('')
    action.clear()
    onClose()
  }
  function submit(proof: 'password' | 'passkey') {
    if (
      action.busy ||
      !ready.current ||
      (proof === 'password' && (!passwordEligible || !password)) ||
      (proof === 'passkey' && !passkeyEligible)
    )
      return
    setMethod(proof)
    void action.run(
      async () => {
        if (proof === 'password') await confirmPassword(password)
        else await verifyPasskey('confirm')
        setPassword('')
        if (!ready.current)
          throw new Error(
            t(
              'Access is being refreshed. Try again when ready.',
              'Akses sedang diperbarui. Coba lagi saat tersedia.',
            ),
          )
        await onCommit()
      },
      (error) => {
        setPassword('')
        onError(error)
      },
    )
  }
  function choose(next: 'password' | 'passkey') {
    if (action.busy || next === activeMethod) return
    setPassword('')
    action.clear()
    setMethod(next)
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        size="standard"
        layout="scroll"
        showCloseButton={!action.busy}
        onEscapeKeyDown={(e) => {
          if (action.busy) e.preventDefault()
        }}
        onInteractOutside={(e) => {
          if (action.busy) e.preventDefault()
        }}
      >
        <DialogHeader className="border-b px-5 py-4 pr-14">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto space-y-4 px-5 py-4">
          <div className="space-y-3 text-sm">{summary}</div>
          <p className="text-sm text-muted-foreground">
            {t(
              'Verify your identity to complete this change.',
              'Verifikasi identitas untuk menyelesaikan perubahan ini.',
            )}
          </p>
          {passwordEligible && passkeyEligible && (
            <div
              className="grid grid-cols-2 gap-2"
              role="group"
              aria-label={t('Confirmation method', 'Metode konfirmasi')}
            >
              <Button
                type="button"
                variant={activeMethod === 'password' ? 'secondary' : 'outline'}
                aria-pressed={activeMethod === 'password'}
                className="min-h-11 min-w-0 whitespace-normal"
                disabled={action.busy}
                onClick={() => choose('password')}
              >
                <KeyRound aria-hidden="true" />
                {t('Password', 'Kata sandi')}
              </Button>
              <Button
                type="button"
                variant={activeMethod === 'passkey' ? 'secondary' : 'outline'}
                aria-pressed={activeMethod === 'passkey'}
                className="min-h-11 min-w-0 whitespace-normal"
                disabled={action.busy}
                onClick={() => choose('passkey')}
              >
                <Fingerprint aria-hidden="true" />
                {t('Passkey', 'Passkey')}
              </Button>
            </div>
          )}
          {passwordEligible && activeMethod === 'password' && (
            <form
              id={formId}
              onSubmit={(e) => {
                e.preventDefault()
                submit('password')
              }}
            >
              <PasswordField
                id="access-proof-password"
                value={password}
                onChange={setPassword}
                label={t('Confirm password', 'Konfirmasi kata sandi')}
                disabled={action.busy}
              />
            </form>
          )}
          {passkeyEligible && activeMethod === 'passkey' && (
            <p className="text-sm text-muted-foreground">
              {t(
                'Confirm with the passkey enrolled on your device.',
                'Konfirmasi dengan passkey yang terdaftar di perangkat Anda.',
              )}
            </p>
          )}
          {!passwordEligible && !passkeyEligible && (
            <p role="status" className="text-sm text-muted-foreground">
              {security.isLoading || options.isLoading || passkeys.isLoading
                ? t(
                    'Checking available confirmation methods…',
                    'Memeriksa metode konfirmasi…',
                  )
                : t(
                    'A supported confirmation method is not available on this session.',
                    'Metode konfirmasi yang didukung tidak tersedia pada sesi ini.',
                  )}
            </p>
          )}
          {method === 'passkey' ? (
            <PasskeyErrorNotice error={action.error} />
          ) : (
            <AuthError error={action.error} />
          )}
        </div>
        <DialogFooter className="mx-0 mb-0 shrink-0 flex-col-reverse gap-2 border-t px-5 py-4 sm:flex-row sm:flex-wrap">
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-11 w-full flex-none whitespace-normal sm:w-auto"
            disabled={action.busy}
            onClick={close}
          >
            {t('Cancel', 'Batal')}
          </Button>
          <WorkingButton
            className="h-auto min-h-11 w-full flex-none whitespace-normal sm:w-auto"
            type={activeMethod === 'password' ? 'submit' : 'button'}
            form={activeMethod === 'password' ? formId : undefined}
            onClick={
              activeMethod === 'passkey' ? () => submit('passkey') : undefined
            }
            disabled={!methodReady || !authorityReady}
            busy={action.busy}
            variant={destructive ? 'destructive' : 'default'}
          >
            {actionLabel}
          </WorkingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
