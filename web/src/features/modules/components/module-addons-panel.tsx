import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { useAuthLanguage } from '@/features/auth'
import type { useAddonActivation } from './use-addon-activation'

/** The only modal for activation from Modules and Settings. */
export function AddonActivationProofDialog({
  accountId,
  label,
  activation,
}: {
  accountId: string
  label: string
  activation: ReturnType<typeof useAddonActivation>
}) {
  const { t } = useAuthLanguage()
  const review = activation.review
  if (!review) return null
  return (
    <AccessProofDialog
      key={review.key + ':' + review.expectedVersion + ':' + review.enabled}
      accountId={accountId}
      title={
        review.enabled
          ? t('Enable ' + label, 'Aktifkan ' + label)
          : t('Disable ' + label, 'Nonaktifkan ' + label)
      }
      description={t(
        'Review this application-wide change and verify your identity.',
        'Tinjau perubahan untuk seluruh aplikasi ini dan verifikasi identitas Anda.',
      )}
      summary={
        <div className="space-y-2 rounded-lg border bg-muted/30 p-4">
          <p className="font-medium">
            {review.enabled
              ? t('Enable feature availability', 'Aktifkan ketersediaan fitur')
              : t(
                  'Disable feature availability',
                  'Nonaktifkan ketersediaan fitur',
                )}
          </p>
          <p className="leading-relaxed text-muted-foreground">
            {review.enabled
              ? t(
                  'Only eligible accounts can use this add-on. Existing role and audience rules still apply.',
                  'Hanya akun yang memenuhi syarat dapat menggunakan add-on. Aturan peran dan audiens tetap berlaku.',
                )
              : t(
                  'Users can no longer use this add-on while disabled. Existing records are not deleted by this action.',
                  'Pengguna tidak dapat menggunakan add-on selama nonaktif. Tindakan ini tidak menghapus catatan yang ada.',
                )}
          </p>
        </div>
      }
      actionLabel={
        review.enabled
          ? t('Enable add-on', 'Aktifkan add-on')
          : t('Disable add-on', 'Nonaktifkan add-on')
      }
      authorityReady={activation.authorityReady}
      destructive={!review.enabled}
      onClose={activation.close}
      onCommit={activation.commit}
      onError={() => {
        /* Shared proof dialog owns safe validation feedback. */
      }}
    />
  )
}
