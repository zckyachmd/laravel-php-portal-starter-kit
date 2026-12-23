import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  AuthError,
  PasswordField,
  useAuthAction,
  useAuthLanguage,
  useSessionRefresh,
  WorkingButton,
  validNewPassword,
} from '@/features/auth'
import { changePassword } from '../api/account-client'

export function PasswordSettings() {
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saved, setSaved] = useState(false)
  function clear() {
    setCurrent('')
    setPassword('')
    setConfirm('')
    action.clear()
  }
  function close() {
    if (!action.busy) {
      setOpen(false)
      clear()
    }
  }
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          clear()
          setSaved(false)
          setOpen(true)
        }}
      >
        <KeyRound aria-hidden="true" />
        {t('Change password', 'Ubah kata sandi')}
      </Button>
      {saved && (
        <p role="status" className="text-sm text-muted-foreground mt-2">
          {t(
            'Password updated. Other device sessions have ended.',
            'Kata sandi diperbarui. Sesi perangkat lain telah berakhir.',
          )}
        </p>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) close()
        }}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (action.busy) event.preventDefault()
          }}
          onPointerDownOutside={(event) => {
            if (action.busy) event.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('Change password', 'Ubah kata sandi')}</DialogTitle>
            <DialogDescription>
              {t(
                'Enter your current and new passwords. Other device sessions will be signed out.',
                'Masukkan kata sandi saat ini dan yang baru. Sesi perangkat lain akan dikeluarkan.',
              )}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              void action.run(async () => {
                await changePassword({
                  current_password: current,
                  password,
                  password_confirmation: confirm,
                })
                clear()
                setOpen(false)
                setSaved(true)
                await refresh()
              })
            }}
          >
            <AuthError
              error={action.error}
              invalid={t(
                'Check your current password and new password requirements.',
                'Periksa kata sandi saat ini serta persyaratan kata sandi baru.',
              )}
            />
            <PasswordField
              id="change-current-password"
              value={current}
              onChange={setCurrent}
              label={t('Current password', 'Kata sandi saat ini')}
              disabled={action.busy}
            />
            <PasswordField
              id="change-new-password"
              value={password}
              onChange={setPassword}
              label={t('New password', 'Kata sandi baru')}
              disabled={action.busy}
              autoComplete="new-password"
              description={t(
                'At least 12 characters, up to 72 UTF-8 bytes.',
                'Minimal 12 karakter, maksimal 72 byte UTF-8.',
              )}
            />
            <PasswordField
              id="change-confirm"
              value={confirm}
              onChange={setConfirm}
              label={t('Confirm new password', 'Konfirmasi kata sandi baru')}
              disabled={action.busy}
              autoComplete="new-password"
            />
            {confirm && confirm !== password && (
              <p role="status" className="text-sm text-destructive">
                {t('Passwords do not match.', 'Kata sandi tidak sama.')}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={action.busy}
                onClick={close}
              >
                {t('Cancel', 'Batal')}
              </Button>
              <WorkingButton
                type="submit"
                busy={action.busy}
                disabled={
                  !current ||
                  !validNewPassword(password) ||
                  password !== confirm
                }
              >
                {t('Update password', 'Perbarui kata sandi')}
              </WorkingButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
