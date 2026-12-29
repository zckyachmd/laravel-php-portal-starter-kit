import type { ReactNode } from 'react'
import { useAuthLanguage } from '@/features/auth'
import { AccessIdentity } from './access-presentation'
import type { InvitationRecord } from '../api/invitations-client'

export function OfferSummary({
  identity,
  facts,
  children,
}: {
  identity?: ReactNode
  facts: { label: string; value: ReactNode }[]
  children?: ReactNode
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border">
      {identity && (
        <div className="border-b bg-muted/25 p-3 sm:p-4">{identity}</div>
      )}
      <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 p-3 text-sm sm:grid-cols-2 sm:p-4">
        {facts.map(({ label, value }) => (
          <div key={label} className="min-w-0 space-y-1">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {children && <div className="border-t p-3 sm:p-4">{children}</div>}
    </div>
  )
}

export function InvitationTarget({
  invitation,
}: {
  invitation: InvitationRecord
}) {
  const { t } = useAuthLanguage()
  return (
    <OfferSummary
      identity={
        <AccessIdentity
          name={
            invitation.recipient_name ||
            (invitation.recipient_kind === 'new_account'
              ? t('New account', 'Akun baru')
              : t('Recipient', 'Penerima'))
          }
          secondary={invitation.recipient_email}
          wrap
        />
      }
      facts={[
        {
          label: t('Offered role', 'Peran yang ditawarkan'),
          value: invitation.role_name,
        },
        {
          label:
            invitation.scope === 'team'
              ? t('Team', 'Tim')
              : t('Scope', 'Cakupan'),
          value:
            invitation.scope === 'team'
              ? (invitation.team_name ?? t('Team', 'Tim'))
              : t('Application access', 'Akses aplikasi'),
        },
      ]}
    />
  )
}
