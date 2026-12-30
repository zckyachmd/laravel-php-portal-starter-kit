import { useId, useState } from 'react'
import { PasswordField, useAuthAction, useAuthLanguage } from '@/features/auth'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessTargetSummary } from '@/features/access-management/components/offer-summary'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { recoverUserSecurity, type UserDetail } from '../api/users-client'

export function UserSecurityRecoveryFlow({
  action,
  detail,
  authorityReady,
  onClose,
  onSaved,
}: {
  action: 'reset-totp' | 'remove-passkeys'
  detail: UserDetail
  authorityReady: boolean
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const { t } = useAuthLanguage()
  const request = useAuthAction()
  const [reason, setReason] = useState('')
  const [password, setPassword] = useState('')
  const reasonId = useId(),
    passwordId = useId()
  const target = detail.user
  const [reviewedVersion] = useState(target.access_revision)
  const [reviewedPasskeyCount] = useState(target.security.passkey_count)
  const [reviewedMfa] = useState(target.security.mfa_enrolled)
  const changed =
    target.access_revision !== reviewedVersion ||
    target.security.passkey_count !== reviewedPasskeyCount ||
    target.security.mfa_enrolled !== reviewedMfa
  const title =
    action === 'reset-totp'
      ? t('Reset authenticator', 'Reset autentikator')
      : t('Remove passkeys', 'Hapus passkey')
  const impact =
    action === 'reset-totp'
      ? t(
          'The enrolled authenticator and recovery codes will be removed. The retained passkey remains required, and all target sessions end.',
          'Autentikator dan kode pemulihan akan dihapus. Passkey yang dipertahankan tetap diwajibkan, dan semua sesi target diakhiri.',
        )
      : t(
          'All registered passkeys will be removed. The enrolled authenticator remains required, and all target sessions end.',
          'Semua passkey terdaftar akan dihapus. Autentikator yang terdaftar tetap diwajibkan, dan semua sesi target diakhiri.',
        )
  return (
    <AccessActionDialog
      title={title}
      description={t(
        'Confirm the recovery for this exact account. The target will be notified.',
        'Konfirmasi pemulihan akun ini. Target akan diberi tahu.',
      )}
      submitLabel={title}
      destructive
      busy={request.busy}
      error={request.error}
      disabled={!authorityReady || changed || !reason.trim() || !password}
      onClose={() => {
        setPassword('')
        onClose()
      }}
      onSubmit={() => {
        if (!authorityReady || changed) return
        const currentPassword = password
        setPassword('')
        void request.run(async () => {
          await recoverUserSecurity(target.id, action, {
            version: reviewedVersion,
            reason: reason.trim(),
            current_password: currentPassword,
          })
          await onSaved()
        })
      }}
    >
      <AccessTargetSummary
        target={{
          label: t('Target account', 'Akun target'),
          name: target.name,
          account: { secondary: target.email, verified: target.email_verified },
        }}
      >
        <p className="text-sm font-medium">{t('Impact', 'Dampak')}</p>
        <p className="mt-1 text-sm">{impact}</p>
      </AccessTargetSummary>
      {changed && (
        <p role="status" className="text-sm text-destructive">
          {t(
            'Authentication state changed. Close and review the latest account before continuing.',
            'Status autentikasi berubah. Tutup dan tinjau akun terbaru sebelum melanjutkan.',
          )}
        </p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor={reasonId}>{t('Reason', 'Alasan')}</Label>
        <Textarea
          id={reasonId}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t(
            'Explain the reason; do not include credentials.',
            'Jelaskan alasan; jangan sertakan kredensial.',
          )}
          className="min-h-28 resize-y"
          maxLength={500}
          required
          disabled={request.busy}
        />
        <p className="text-xs text-muted-foreground">
          {t(
            'Required for the audit history.',
            'Diperlukan untuk riwayat audit.',
          )}
        </p>
      </div>
      <PasswordField
        id={passwordId}
        value={password}
        onChange={setPassword}
        disabled={request.busy}
        label={t('Confirm your password', 'Konfirmasi kata sandi Anda')}
      />
    </AccessActionDialog>
  )
}
