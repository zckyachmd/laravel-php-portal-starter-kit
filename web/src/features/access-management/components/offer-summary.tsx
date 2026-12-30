import type { ReactNode } from 'react'
import { useAuthLanguage } from '@/features/auth'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { AccessIdentity } from './access-presentation'
import type { InvitationRecord } from '../api/invitations-client'

type TargetFact = { label: string; value: ReactNode; fullWidth?: boolean }

export function OfferSummary({
  identity,
  facts = [],
  children,
}: {
  identity?: ReactNode
  facts?: readonly TargetFact[]
  children?: ReactNode
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border">
      {identity && (
        <div
          className={cn(
            'bg-muted/25 p-3 sm:p-4',
            facts.length > 0 && 'border-b',
          )}
        >
          {identity}
        </div>
      )}
      {facts.length > 0 && (
        <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 p-3 text-sm sm:grid-cols-2 sm:p-4">
          {facts.map(({ label, value, fullWidth }) => (
            <div
              key={label}
              className={cn('min-w-0 space-y-1', fullWidth && 'sm:col-span-2')}
            >
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {children && <div className="border-t p-3 sm:p-4">{children}</div>}
    </div>
  )
}

export type AccessTarget = {
  label: string
  name: string
  account?: { secondary?: string | null; verified?: boolean }
  facts?: readonly TargetFact[]
}

/** One explicit target, then its scoped facts. Account data is only supplied
 * by the caller's already authorized projection; the card performs no reads. */
export function AccessTargetSummary({
  target,
  facts = [],
  children,
}: {
  target: AccessTarget
  facts?: readonly TargetFact[]
  children?: ReactNode
}) {
  return (
    <OfferSummary
      identity={
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            {target.label}
          </p>
          {target.account ? (
            <AccessIdentity
              name={target.name}
              secondary={target.account.secondary}
              verified={target.account.verified}
              wrap
            />
          ) : (
            <p className="text-base font-semibold [overflow-wrap:anywhere]">
              {target.name}
            </p>
          )}
        </div>
      }
      facts={[...(target.facts ?? []), ...facts]}
    >
      {children}
    </OfferSummary>
  )
}

/** Confirmation must show the entire proposed role set, not a truncated count. */
export function ReviewedRoleSet({
  names,
  empty,
}: {
  names: readonly string[]
  empty: string
}) {
  return names.length ? (
    <ul className="flex min-w-0 flex-wrap gap-1.5" role="list">
      {names.map((name, index) => (
        <li key={index} className="min-w-0 max-w-full">
          <Badge
            variant="outline"
            className="h-auto min-h-5 max-w-full whitespace-normal text-left font-normal [overflow-wrap:anywhere]"
          >
            {name}
          </Badge>
        </li>
      ))}
    </ul>
  ) : (
    <span className="text-muted-foreground">{empty}</span>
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
