import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Fingerprint } from 'lucide-react'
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
  browserPasskeysAvailable,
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
  const passkeyEligible =
    !passkeys.isError &&
    options.data?.passkeys_enabled === true &&
    !!passkeys.data?.passkeys.length &&
    browserPasskeysAvailable()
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        size="standard"
        showCloseButton={!action.busy}
        onEscapeKeyDown={(e) => {
          if (action.busy) e.preventDefault()
        }}
        onInteractOutside={(e) => {
          if (action.busy) e.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">{summary}</div>
        <p className="text-sm text-muted-foreground">
          {t(
            'Verify your identity to complete this change.',
            'Verifikasi identitas untuk menyelesaikan perubahan ini.',
          )}
        </p>
        {passwordEligible && (
          <form
            className="space-y-3"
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
            <WorkingButton
              className="min-h-11 w-full whitespace-normal"
              type="submit"
              disabled={!password || !authorityReady}
              busy={action.busy}
              variant={destructive ? 'destructive' : 'default'}
            >
              {actionLabel}
            </WorkingButton>
          </form>
        )}
        {passkeyEligible && (
          <WorkingButton
            className="min-h-11 w-full whitespace-normal"
            variant="outline"
            busy={action.busy}
            disabled={!authorityReady}
            onClick={() => submit('passkey')}
          >
            <Fingerprint aria-hidden="true" className="shrink-0" />
            {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
          </WorkingButton>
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
        <DialogFooter>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={action.busy}
            onClick={close}
          >
            {t('Cancel', 'Batal')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
