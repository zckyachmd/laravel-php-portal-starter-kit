import {
  AuthLayout,
  AuthHeading,
  AuthError,
  WorkingButton,
  SignOutButton,
  useAuthAction,
  useAuthLanguage,
  useSessionRefresh,
} from '@/features/auth'
export function AccessRequiredPage() {
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  return (
    <AuthLayout>
      <AuthHeading
        title={t('Workspace access required', 'Akses ruang kerja diperlukan')}
        description={t(
          'Your identity is verified, but no eligible application access has been granted. Ask an administrator to review your access.',
          'Identitas Anda telah diverifikasi, tetapi akses aplikasi yang memenuhi syarat belum diberikan. Hubungi administrator untuk meninjau akses Anda.',
        )}
      />
      <AuthError error={action.error} />
      <WorkingButton
        className="w-full"
        busy={action.busy}
        onClick={() =>
          void action.run(async () => {
            await refresh()
          })
        }
      >
        {t('Check access again', 'Periksa akses kembali')}
      </WorkingButton>
      <div className="flex justify-center">
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}
