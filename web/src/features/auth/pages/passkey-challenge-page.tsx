import { usePasskeySupport } from '../api/use-passkey-support'
import { AuthLayout, AuthHeading } from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import { WorkingButton } from '../components/auth-action'
import { useAuthAction } from '../components/auth-action-state'
import { SignOutButton } from '../components/sign-out-button'
import { PasskeyErrorNotice, PasskeyVisual } from '../components/passkey-action'
import { PasskeyUnavailable, verifyPasskey } from '../api/passkey-client'
import { useSessionRefresh, useAuthOptions } from '../api/use-auth-session'
export function PasskeyChallengePage() {
  const { t } = useAuthLanguage()
  const session = useSessionRefresh()
  const options = useAuthOptions()
  const devicePasskeysSupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const action = useAuthAction()
  const eligible =
    options.data?.passkeys_enabled &&
    !options.isError &&
    devicePasskeysSupported &&
    !(action.error instanceof PasskeyUnavailable)
  return (
    <AuthLayout>
      <AuthHeading
        title={t('Verify with your passkey', 'Verifikasi dengan passkey')}
        description={t(
          'Use your registered security device to complete sign in.',
          'Gunakan perangkat keamanan terdaftar untuk menyelesaikan proses masuk.',
        )}
      />
      {eligible && (
        <PasskeyVisual guest pending={action.busy}>
          {action.busy
            ? t(
                'Follow the prompt on your device.',
                'Ikuti petunjuk pada perangkat Anda.',
              )
            : t(
                'Your browser securely connects to your registered device.',
                'Browser terhubung secara aman dengan perangkat terdaftar.',
              )}
        </PasskeyVisual>
      )}
      {eligible && <PasskeyErrorNotice guest error={action.error} />}
      {eligible ? (
        <WorkingButton
          className="w-full"
          busy={action.busy}
          onClick={() =>
            void action.run(async () => {
              await verifyPasskey('confirm')
              await session()
            })
          }
        >
          {t('Continue with passkey', 'Lanjutkan dengan passkey')}
        </WorkingButton>
      ) : (
        <p className="text-sm text-muted-foreground">
          {options.isPending
            ? t('Checking availability…', 'Memeriksa ketersediaan…')
            : options.data?.passkeys_enabled === false
              ? t(
                  'Your registered passkey is required, but this portal cannot use passkeys right now. Contact support or try again after service is restored.',
                  'Passkey terdaftar Anda diperlukan, tetapi portal ini belum dapat menggunakan passkey. Hubungi bantuan atau coba lagi setelah layanan dipulihkan.',
                )
              : t(
                  'Passkey is not available here. Sign out and try on a supported device.',
                  'Passkey tidak tersedia di sini. Keluar dan coba pada perangkat yang mendukung.',
                )}
        </p>
      )}
      <SignOutButton variant="outline" />
    </AuthLayout>
  )
}
