import { useRef, useState, type FormEvent } from 'react'
import { KeyRound, Plus, Trash2 } from 'lucide-react'
import {
  WorkingButton,
  PasswordField,
  PasskeyVisual,
  PasskeyErrorNotice,
  useAuthAction,
  useAuthLanguage,
  useAuthOptions,
  browserPasskeysAvailable,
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
import { removePasskey } from '../api/account-client'
import { AccountPending } from './account-layout'
import type { AccountPasskey } from '@/services/api/generated/accountPasskey'

type Operation = { kind: 'add' } | { kind: 'remove'; target: AccountPasskey }
export function PasskeySettings({
  id,
  timezone,
  passwordEnabled,
}: {
  id: string
  timezone: string
  passwordEnabled: boolean
}) {
  const { t, language } = useAuthLanguage()
  const options = useAuthOptions()
  const enabled = !options.isError && options.data?.passkeys_enabled === true
  const keys = useAccountPasskeys(id, enabled)
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const [operation, setOperation] = useState<Operation | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const [name, setName] = useState('')
  const [proof, setProof] = useState(false)
  const [password, setPassword] = useState('')
  const browser = browserPasskeysAvailable()
  if (!enabled) return null
  function reset() {
    setOperation(null)
    setPassword('')
    setName('')
    setProof(false)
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
    if (!operation) return
    const selected = operation
    void action.run(
      async () => {
        if (proofMethod === 'password') {
          await confirmPassword(password)
          setPassword('')
        } else if (proofMethod === 'passkey') await verifyPasskey('confirm')
        if (selected.kind === 'add') await registerPasskey(name.trim())
        else await removePasskey(selected.target.id)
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
      {' '}
      {operation?.kind === 'add' &&
        (action.busy ? (
          <PasskeyVisual pending guest>
            {t(
              'Follow your device prompt. If you cancel there, you can retry here without leaving Security.',
              'Ikuti petunjuk perangkat. Jika dibatalkan, Anda dapat mencoba lagi tanpa meninggalkan Keamanan.',
            )}
          </PasskeyVisual>
        ) : (
          <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
            <KeyRound
              className="mt-0.5 size-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">
                {t(
                  'Your private key stays on your device',
                  'Kunci privat tetap di perangkat Anda',
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'The browser will request device unlock or a compatible security key.',
                  'Browser akan meminta pembuka kunci perangkat atau kunci keamanan yang kompatibel.',
                )}
              </p>
            </div>
          </div>
        ))}
      <PasskeyErrorNotice error={action.error} />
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
          submit(proof ? 'password' : undefined)
        }}
      >
        {operation?.kind === 'add'
          ? !action.busy && (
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
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Choose a name that helps you recognize this device later.',
                    'Pilih nama yang membantu mengenali perangkat ini nanti.',
                  )}
                </p>
              </div>
            )
          : operation?.kind === 'remove' && (
              <p className="text-sm font-medium break-all">
                {operation.target.name}
              </p>
            )}
        {proof && !action.busy && (
          <p className="text-sm text-muted-foreground">
            {t(
              'Confirm your identity to continue.',
              'Konfirmasi identitas Anda untuk melanjutkan.',
            )}
          </p>
        )}
        {proof && passwordEnabled && !action.busy && (
          <PasswordField
            value={password}
            onChange={setPassword}
            label={t('Confirm password', 'Konfirmasi kata sandi')}
            disabled={action.busy}
            id="passkey-proof"
          />
        )}
        {proof && browser && !!keys.data?.passkeys.length && !action.busy && (
          <WorkingButton
            type="button"
            variant="outline"
            busy={action.busy}
            className="account-action-control w-full"
            disabled={operation?.kind === 'add' && !name.trim()}
            onClick={() => submit('passkey')}
          >
            <KeyRound aria-hidden="true" />
            {t('Confirm with a passkey', 'Konfirmasi dengan passkey')}
          </WorkingButton>
        )}
        <DialogFooter className="account-action-row">
          <Button
            type="button"
            variant="outline"
            disabled={action.busy}
            onClick={close}
          >
            {action.busy && operation?.kind === 'add'
              ? t('Cancel in device prompt', 'Batalkan di perangkat')
              : t('Cancel', 'Batal')}
          </Button>
          {(!proof || passwordEnabled) && (
            <WorkingButton
              type="submit"
              busy={action.busy}
              variant={operation?.kind === 'remove' ? 'destructive' : 'default'}
              disabled={
                (operation?.kind === 'add' && !name.trim()) ||
                (proof && !password)
              }
            >
              {operation?.kind === 'add'
                ? action.busy
                  ? t('Waiting…', 'Menunggu…')
                  : t('Create passkey', 'Buat passkey')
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
        <CardHeader className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <CardTitle>{t('Passkeys', 'Passkey')}</CardTitle>
            <CardDescription>
              {t(
                'Use your device to sign in securely.',
                'Gunakan perangkat untuk masuk secara aman.',
              )}
            </CardDescription>
          </div>
          {browser && keys.data && !keys.isError && (
            <Button
              className="account-action-control"
              onClick={(event) => open({ kind: 'add' }, event.currentTarget)}
            >
              <Plus aria-hidden="true" />
              {t('Add passkey', 'Tambah passkey')}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {!browser && (
            <p className="text-sm text-muted-foreground mb-4">
              {t(
                'This browser cannot register a passkey. Registered passkeys can still be managed.',
                'Browser ini tidak dapat mendaftarkan passkey. Passkey terdaftar masih dapat dikelola.',
              )}
            </p>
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
                  className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0"
                >
                  <div className="flex gap-3 flex-1 min-w-0 items-start">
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
                    className="account-action-control"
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
                    'Choose a name, then follow your device’s security prompt.',
                    'Pilih nama, lalu ikuti petunjuk keamanan pada perangkat Anda.',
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
