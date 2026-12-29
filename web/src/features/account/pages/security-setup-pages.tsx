import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  useAuthLanguage,
  useAuthOptions,
  useSessionIdentity,
  useSessionRefresh,
  browserPasskeysAvailable,
} from '@/features/auth'
import { AccountLayout, AccountPending } from '../components/account-layout'
import { TotpSettings } from '../components/totp-settings'
import { PasskeySettings } from '../components/passkey-settings'
import {
  useAccountSecurity,
  useAccountPreferences,
  useAccountPasskeys,
} from '../api/account-queries'

function useSecurityContext() {
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const security = useAccountSecurity(id)
  const prefs = useAccountPreferences(id)
  const options = useAuthOptions()
  const passkeys = useAccountPasskeys(
    id,
    !options.isError && options.data?.passkeys_enabled === true,
  )
  return {
    id,
    security,
    prefs,
    options,
    passkeyEligible:
      !passkeys.isError &&
      !!passkeys.data?.passkeys.length &&
      browserPasskeysAvailable(),
  }
}
export function AuthenticatorSetupPage() {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const ctx = useSecurityContext()
  const refresh = useSessionRefresh()
  const [activated, setActivated] = useState(false)
  async function completeActivation() {
    setActivated(true)
    // The acknowledgment already succeeded. A refresh error must not replay the activation.
    await Promise.allSettled([refresh()])
    await navigate({ to: '/account/security', replace: true })
  }
  return (
    <AccountLayout
      hideSectionHeading
      back={{
        to: '/account/security',
        label: t('Back to security', 'Kembali ke keamanan'),
      }}
      title={t('Authenticator setup', 'Pengaturan autentikator')}
      description={t(
        'Manage time-based verification codes for your signed-in account.',
        'Kelola kode verifikasi berbasis waktu untuk akun Anda.',
      )}
    >
      <div className="mx-auto w-full max-w-[51.25rem] space-y-5">
        <div className="space-y-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
              {t('Set up authenticator', 'Siapkan autentikator')}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {t(
                'Add time-based verification to your account.',
                'Tambahkan verifikasi berbasis waktu untuk akun Anda.',
              )}
            </p>
          </div>
        </div>
        {activated ? (
          <div
            role="status"
            aria-live="polite"
            className="py-8 text-sm text-muted-foreground"
          >
            {t(
              'Authenticator activated. Loading security settings…',
              'Autentikator aktif. Memuat pengaturan keamanan…',
            )}
          </div>
        ) : !ctx.security.data || ctx.security.isError ? (
          <AccountPending
            variant="authenticator"
            error={ctx.security.error}
            retry={() => void ctx.security.refetch()}
          />
        ) : ctx.security.data.totp_enabled &&
          !ctx.security.data.totp_recovery_pending ? (
          <Alert>
            <AlertDescription>
              {t(
                'Your authenticator is already enabled. Manage it from Security.',
                'Autentikator Anda sudah aktif. Kelola dari Keamanan.',
              )}
            </AlertDescription>
          </Alert>
        ) : (
          <TotpSettings
            enabled={ctx.security.data.totp_enabled}
            pending={ctx.security.data.totp_recovery_pending}
            passwordEnabled={ctx.security.data.password_enabled}
            passkeyEnabled={ctx.passkeyEligible}
            initialOperation={
              ctx.security.data.totp_recovery_pending ? 'resume' : 'enroll'
            }
            onChanged={() => ctx.security.refetch()}
            onClose={() => void navigate({ to: '/account/security' })}
            onActivated={completeActivation}
          />
        )}
      </div>
    </AccountLayout>
  )
}
export function AddPasskeyPage() {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const ctx = useSecurityContext()
  return (
    <AccountLayout
      back={{
        to: '/account/security',
        label: t('Back to security', 'Kembali ke keamanan'),
      }}
      title={t('Add a passkey', 'Tambah passkey')}
      description={t(
        'Manage passkeys for your signed-in account.',
        'Kelola passkey untuk akun Anda.',
      )}
    >
      {!ctx.security.data || ctx.security.isError || ctx.options.isPending ? (
        <AccountPending
          variant="passkey"
          error={ctx.security.error}
          retry={() => void ctx.security.refetch()}
        />
      ) : ctx.options.isError ||
        !ctx.options.data?.passkeys_enabled ||
        !browserPasskeysAvailable() ? (
        <Alert>
          <AlertDescription>
            {t(
              'Passkeys are not available on this device or account.',
              'Passkey tidak tersedia pada perangkat atau akun ini.',
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <PasskeySettings
          id={ctx.id}
          timezone={ctx.prefs.data?.timezone ?? 'Asia/Jakarta'}
          passwordEnabled={ctx.security.data.password_enabled}
          inline
          onClose={() => void navigate({ to: '/account/security' })}
        />
      )}
    </AccountLayout>
  )
}
