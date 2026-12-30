import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import {
  AccessTargetSummary,
  ReviewedRoleSet,
} from '@/features/access-management/components/offer-summary'
import { useAuthLanguage } from '@/features/auth'
import { saveAppRoles, type UserDetail } from '../api/users-client'
export function UserAppRoleFlow({
  accountId,
  authorityReady = true,
  detail,
  onClose,
  onSaved,
}: {
  accountId: string
  authorityReady?: boolean
  detail: UserDetail
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const { t } = useAuthLanguage(),
    [version] = useState(detail.user.access_revision),
    [selected, setSelected] = useState<string[]>(
      detail.user.app_roles.map((role) => role.id),
    ),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const current = detail.user.app_roles,
    choices = [
      ...current,
      ...detail.assignable_app_roles
        .filter((role) => !current.some((c) => c.id === role.id))
        .map((role) => ({ ...role, protected: false })),
    ]
  const change =
    selected.length !== current.length ||
    selected.some((id) => !current.some((role) => role.id === id))
  const title = t('Assign application roles', 'Tetapkan peran aplikasi')
  const target = {
    label: t('Target account', 'Akun target'),
    name: detail.user.name,
    account: {
      secondary: detail.user.email,
      verified: detail.user.email_verified,
    },
    facts: [
      {
        label: t('Scope', 'Cakupan'),
        value: t('Application access', 'Akses aplikasi'),
      },
    ],
  }
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        authorityReady={authorityReady}
        title={title}
        description={t(
          'Confirm the exact account and application role set.',
          'Konfirmasi akun dan kumpulan peran aplikasi yang tepat.',
        )}
        summary={
          <AccessTargetSummary
            target={target}
            facts={[
              {
                label: t('Application roles', 'Peran aplikasi'),
                fullWidth: true,
                value: (
                  <ReviewedRoleSet
                    names={choices
                      .filter((role) => selected.includes(role.id))
                      .map((role) => role.name)}
                    empty={t(
                      'No application roles',
                      'Tidak ada peran aplikasi',
                    )}
                  />
                ),
              },
            ]}
          />
        }
        actionLabel={title}
        onClose={() => setProof(false)}
        onCommit={async () => {
          await saveAppRoles(detail.user.id, { version, role_ids: selected })
          await onSaved()
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={title}
      description={t(
        'Review the account and select its application roles.',
        'Tinjau akun dan pilih peran aplikasinya.',
      )}
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={error}
      disabled={!change || !authorityReady}
      onClose={onClose}
      onSubmit={() => {
        setError(null)
        setProof(true)
      }}
    >
      <AccessTargetSummary target={target} />
      <p className="text-sm text-muted-foreground">
        {t(
          'Protected or non-delegable roles cannot be removed here.',
          'Peran yang dilindungi atau tidak dapat didelegasikan tidak dapat dilepas di sini.',
        )}
      </p>
      <fieldset className="space-y-2">
        <legend className="sr-only">
          {t('Application roles', 'Peran aplikasi')}
        </legend>
        {choices.map((role) => (
          <label
            key={role.id}
            className="flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm"
          >
            <Checkbox
              checked={selected.includes(role.id)}
              disabled={
                role.protected ||
                !detail.assignable_app_roles.some((r) => r.id === role.id)
              }
              onCheckedChange={(v) =>
                setSelected((old) =>
                  v === true
                    ? [...new Set([...old, role.id])]
                    : old.filter((id) => id !== role.id),
                )
              }
            />
            <span className="min-w-0 break-words">
              {role.name}
              {role.protected && (
                <span className="block text-xs text-muted-foreground">
                  {t('Protected', 'Dilindungi')}
                </span>
              )}
            </span>
          </label>
        ))}
      </fieldset>
    </AccessActionDialog>
  )
}
