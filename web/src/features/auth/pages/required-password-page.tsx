import { useState, type FormEvent } from 'react'
import { AuthHeading, AuthLayout } from '../components/auth-layout'
import { AuthOperationFeedback, WorkingButton } from '../components/auth-action'
import { useAuthAction } from '../components/auth-action-state'
import { useAuthLanguage } from '../components/auth-language-context'
import { useRejectedFormFocus } from '../components/use-rejected-form-focus'
import { PasswordField } from '../components/password-field'
import { SignOutButton } from '../components/sign-out-button'
import {
  useAuthSession,
  useSessionRefresh,
  useAuthOptions,
} from '../api/use-auth-session'
import { validPolicyPassword, passwordPolicyHint } from '../api/password-policy'
import { sessionMutation } from '@/services/api/session-mutation'
import { ApiHttpError } from '@/services/api/client'

export function RequiredPasswordPage() {
  const { t } = useAuthLanguage()
  const session = useAuthSession()
  const options = useAuthOptions()
  const policy = options.isError ? undefined : options.data?.password_policy
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  const formRef = useRejectedFormFocus(action.error)
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [saved, setSaved] = useState(false)
  const fields =
    action.error instanceof ApiHttpError && action.error.status === 422
      ? action.error.validationFields
      : []
  const valid =
    current !== '' &&
    password !== current &&
    validPolicyPassword(password, policy) &&
    confirmation === password
  const expired = session.data?.password_change_reason === 'expired'
  function submit(event: FormEvent) {
    event.preventDefault()
    if (saved) {
      void action.run(async () => {
        await refresh()
      })
      return
    }
    if (!valid) return
    void action.run(async () => {
      await sessionMutation(
        '/api/v1/auth/user/required-password',
        'PATCH',
        {
          current_password: current,
          password,
          password_confirmation: confirmation,
        },
        [204],
      )
      setSaved(true)
      setCurrent('')
      setPassword('')
      setConfirmation('')
      await refresh()
    })
  }
  return (
    <AuthLayout gate>
      <AuthHeading
        title={t('Change your password', 'Ubah kata sandi')}
        description={
          expired
            ? t(
                'Your password has expired. Set a new password to continue.',
                'Kata sandi Anda telah kedaluwarsa. Tetapkan kata sandi baru untuk melanjutkan.',
              )
            : t(
                'Replace your temporary password to continue.',
                'Ganti kata sandi sementara Anda untuk melanjutkan.',
              )
        }
      />
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        <AuthOperationFeedback
          error={action.error}
          operationId="auth.required-password"
          fieldHandled={fields.length > 0}
        />
        {!saved && (
          <>
            <PasswordField
              id="current-password"
              label={t('Current password', 'Kata sandi saat ini')}
              autoComplete="current-password"
              value={current}
              disabled={action.busy}
              onChange={(v) => {
                setCurrent(v)
                action.clear()
              }}
              error={
                fields.includes('current_password')
                  ? t(
                      'Check your current password.',
                      'Periksa kata sandi saat ini.',
                    )
                  : undefined
              }
            />
            <PasswordField
              id="new-password"
              label={t('New password', 'Kata sandi baru')}
              autoComplete="new-password"
              value={password}
              disabled={action.busy}
              onChange={(v) => {
                setPassword(v)
                action.clear()
              }}
              description={passwordPolicyHint(policy, t)}
              error={
                password !== '' && password === current
                  ? t(
                      'Choose a different password.',
                      'Pilih kata sandi yang berbeda.',
                    )
                  : fields.includes('password')
                    ? t(
                        'Check the password requirements.',
                        'Periksa persyaratan kata sandi.',
                      )
                    : undefined
              }
            />
            <PasswordField
              id="confirm-new-password"
              label={t('Confirm new password', 'Konfirmasi kata sandi baru')}
              autoComplete="new-password"
              value={confirmation}
              disabled={action.busy}
              onChange={(v) => {
                setConfirmation(v)
                action.clear()
              }}
              error={
                confirmation !== '' && confirmation !== password
                  ? t('Passwords do not match.', 'Kata sandi tidak sama.')
                  : undefined
              }
            />
          </>
        )}
        <WorkingButton
          type="submit"
          className="w-full"
          busy={action.busy}
          disabled={!saved && !valid}
        >
          {saved
            ? t('Continue', 'Lanjutkan')
            : t('Change password', 'Ubah kata sandi')}
        </WorkingButton>
      </form>
      <div className="flex justify-center">
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}
