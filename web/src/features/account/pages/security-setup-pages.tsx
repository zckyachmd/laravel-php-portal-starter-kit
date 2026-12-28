import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  useAuthLanguage,
  useAuthOptions,
  useSessionIdentity,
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
function BackToSecurity() {
  const { t } = useAuthLanguage()
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2">
      <Link to="/account/security">
        <ArrowLeft aria-hidden="true" />
        {t('Back to security', 'Kembali ke keamanan')}
      </Link>
    </Button>
  )
}
export function AuthenticatorSetupPage() {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const ctx = useSecurityContext()
  return (
    <AccountLayout
      hideSectionHeading
      title={t('Authenticator setup', 'Pengaturan autentikator')}
      description={t(
        'Manage time-based verification codes for your signed-in account.',
        'Kelola kode verifikasi berbasis waktu untuk akun Anda.',
      )}
    >
      <div className="space-y-2">
        <BackToSecurity />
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
      {!ctx.security.data || ctx.security.isError ? (
        <AccountPending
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
        />
      )}
    </AccountLayout>
  )
}
export function AddPasskeyPage() {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const ctx = useSecurityContext()
  return (
    <AccountLayout
      title={t('Add a passkey', 'Tambah passkey')}
      description={t(
        'Manage passkeys for your signed-in account.',
        'Kelola passkey untuk akun Anda.',
      )}
    >
      <BackToSecurity />
      {!ctx.security.data || ctx.security.isError || ctx.options.isPending ? (
        <AccountPending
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
