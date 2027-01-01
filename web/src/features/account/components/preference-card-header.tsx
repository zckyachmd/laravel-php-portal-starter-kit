import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'

export function PreferenceCardHeader({
  kind,
  pending = false,
}: {
  kind: 'appearance' | 'locale' | 'notifications'
  pending?: boolean
}) {
  const { t } = useAuthLanguage()
  const copy = {
    appearance: [
      t('Appearance', 'Tampilan'),
      t(
        'Choose the appearance for your account.',
        'Pilih tampilan untuk akun Anda.',
      ),
    ],
    locale: [
      t('Language & timezone', 'Bahasa & zona waktu'),
      t(
        'Choose the interface language and time format.',
        'Mengatur bahasa antarmuka dan format waktu.',
      ),
    ],
    notifications: [
      t('Notifications', 'Notifikasi'),
      t(
        'Manage alerts on this device and choose what reaches your browser.',
        'Kelola notifikasi perangkat ini dan pilih yang masuk ke browser.',
      ),
    ],
  }[kind]
  return (
    <CardHeader variant="section">
      <CardTitle
        id={
          kind === 'appearance' && !pending
            ? 'preference-theme-label'
            : undefined
        }
      >
        {copy[0]}
      </CardTitle>
      <CardDescription>{copy[1]}</CardDescription>
    </CardHeader>
  )
}
