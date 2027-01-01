import {
  validPolicyPassword,
  passwordPolicyHint,
} from '@/features/auth/api/password-policy'
import { useRef, useState } from 'react'
import { notifyPortal } from '@/components/shared/notify-portal'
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
  AuthOperationFeedback,
  PasswordField,
  useAuthAction,
  useAuthLanguage,
  useSessionRefresh,
  WorkingButton,
  useAuthOptions,
} from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import { changePassword } from '../api/account-client'

export function PasswordSettings() {
  const { t } = useAuthLanguage()
  const options = useAuthOptions()
  const policy = options.isError ? undefined : options.data?.password_policy
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const fields =
    action.error instanceof ApiHttpError ? action.error.validationFields : []
  const invalidCurrent = fields.includes('current_password')
  const invalidNew = fields.includes('password')
  const mismatch = !!confirm && confirm !== password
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
        ref={triggerRef}
        onClick={() => {
          clear()
          setOpen(true)
        }}
      >
        {t('Change password', 'Ubah kata sandi')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) close()
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            if (triggerRef.current?.isConnected) {
              event.preventDefault()
              triggerRef.current.focus({ preventScroll: true })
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
                notifyPortal({
                  operationId: 'account.password.change',
                  title: t('Password updated', 'Kata sandi diperbarui'),
                  description: t(
                    'Other device sessions have ended.',
                    'Sesi perangkat lain telah berakhir.',
                  ),
                  variant: 'success',
                  dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
                })
                await refresh()
              })
            }}
          >
            <AuthOperationFeedback
              error={action.error}
              operationId="account.password.change"
              fieldHandled={invalidCurrent || invalidNew}
            />
            <PasswordField
              id="change-current-password"
              value={current}
              onChange={(value) => {
                setCurrent(value)
                action.clear()
              }}
              error={
                invalidCurrent
                  ? t(
                      'Current password is incorrect.',
                      'Kata sandi saat ini salah.',
                    )
                  : undefined
              }
              label={t('Current password', 'Kata sandi saat ini')}
              disabled={action.busy}
            />
            <PasswordField
              id="change-new-password"
              value={password}
              onChange={(value) => {
                setPassword(value)
                action.clear()
              }}
              error={
                invalidNew
                  ? t(
                      'Choose a valid new password different from your current password.',
                      'Pilih kata sandi baru yang valid dan berbeda dari kata sandi saat ini.',
                    )
                  : undefined
              }
              label={t('New password', 'Kata sandi baru')}
              disabled={action.busy}
              autoComplete="new-password"
              description={passwordPolicyHint(policy, t)}
            />
            <PasswordField
              id="change-confirm"
              value={confirm}
              onChange={(value) => {
                setConfirm(value)
                action.clear()
              }}
              error={
                mismatch
                  ? t('Passwords do not match.', 'Kata sandi tidak sama.')
                  : undefined
              }
              label={t('Confirm new password', 'Konfirmasi kata sandi baru')}
              disabled={action.busy}
              autoComplete="new-password"
            />
            <DialogFooter className="account-action-row">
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
                  invalidCurrent ||
                  invalidNew ||
                  !validPolicyPassword(password, policy) ||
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
