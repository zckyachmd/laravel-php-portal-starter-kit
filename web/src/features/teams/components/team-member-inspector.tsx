import {
  presencePresentation,
  presenceStatusLabel,
} from '@/features/realtime/presence-state'
import {
  InspectorIdentityLoading,
  InspectorLoadingSkeleton,
} from '@/components/shared/page-loading-skeleton'
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import {
  AccessIdentity,
  AccessLoadState,
  AccountState,
} from '@/features/access-management/components/access-presentation'
import {
  AccountInspector,
  InspectorFacts,
} from '@/features/access-management/components/account-inspector'
import { useAccessDate } from '@/features/access-management/components/access-date'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useAuthLanguage } from '@/features/auth'
import {
  getTeamMemberInspector,
  teamQueryPrefix,
  type TeamApiScope,
  type TeamDetail,
  type TeamMemberInspector,
} from '../api/teams-client'

export function TeamMemberIdentity({
  member,
  format,
  compact = false,
  wrap = false,
}: {
  member: Pick<
    TeamMemberInspector,
    | 'name'
    | 'username'
    | 'email_verified'
    | 'presence'
    | 'presence_last_seen_at'
    | 'team_admin'
  >
  format: (value: string | null | undefined) => string
  compact?: boolean
  wrap?: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <AccessIdentity
      name={member.name}
      secondary={member.username.trim() ? '@' + member.username : undefined}
      verified={member.email_verified}
      presence={presencePresentation(
        member.presence,
        member.presence_last_seen_at,
        format,
        t,
      )}
      administratorLabel={
        member.team_admin ? t('Team Admin', 'Admin tim') : undefined
      }
      compact={compact}
      wrap={wrap}
    />
  )
}
export function TeamMemberDrawer({
  team,
  accountId,
  membershipId,
  scope,
  onClose,
  onRestoreFocus,
}: {
  team: TeamDetail
  accountId: string
  membershipId: string
  scope: TeamApiScope
  onClose: () => void
  onRestoreFocus: () => void
}) {
  const { t } = useAuthLanguage(),
    format = useAccessDate()
  const query = useQuery({
    queryKey: [
      teamQueryPrefix(scope),
      accountId,
      team.id,
      'member-inspector',
      membershipId,
    ],
    queryFn: ({ signal }) =>
      getTeamMemberInspector(team.id, membershipId, signal, scope),
    enabled: team.capabilities.view_members,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const denied = !team.capabilities.view_members || accessDenied(query.error)
  useEffect(() => {
    if (denied) queueMicrotask(onClose)
  }, [denied, onClose])
  if (denied) return null
  const member = query.isSuccess ? query.data : undefined
  return (
    <AccountInspector
      title={member?.name ?? t('Member details', 'Detail anggota')}
      description={t('Membership in ', 'Keanggotaan di ') + team.name}
      identity={
        query.isPending ? (
          <InspectorIdentityLoading />
        ) : (
          member && <TeamMemberIdentity member={member} format={format} wrap />
        )
      }
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
    >
      <AccessLoadState
        loading={query.isPending}
        fallback={
          <InspectorLoadingSkeleton
            label={t('Loading member details', 'Memuat detail anggota')}
            member
          />
        }
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {member && (
          <div className="min-w-0 space-y-4">
            <section className="space-y-2">
              <div className="min-w-0">
                <h3 className="font-semibold">
                  {t('Team membership', 'Keanggotaan tim')}
                </h3>
                <p className="break-words text-xs text-muted-foreground">
                  {team.name}
                </p>
              </div>
              <InspectorFacts
                items={[
                  {
                    label: t('Membership', 'Keanggotaan'),
                    value: <AccountState active={member.active} />,
                  },
                  {
                    label: t('Effective access', 'Akses efektif'),
                    value: member.effective
                      ? t('Available', 'Tersedia')
                      : t('Unavailable', 'Tidak tersedia'),
                  },
                  {
                    label: t('Workspace eligibility', 'Kelayakan ruang kerja'),
                    value: member.workspace_eligible
                      ? t('Eligible', 'Memenuhi syarat')
                      : t('Not eligible', 'Tidak memenuhi syarat'),
                  },
                  {
                    label: t('Team administrator', 'Administrator tim'),
                    value: member.team_admin
                      ? t('Yes', 'Ya')
                      : t('No', 'Tidak'),
                  },
                  {
                    label: t('Email verification', 'Verifikasi email'),
                    value: member.email_verified
                      ? t('Verified', 'Terverifikasi')
                      : t('Not verified', 'Belum terverifikasi'),
                  },
                  {
                    label: t('Presence', 'Kehadiran'),
                    value: presenceStatusLabel(
                      presencePresentation(
                        member.presence,
                        member.presence_last_seen_at,
                        format,
                        t,
                      ),
                      t,
                    ),
                  },
                  {
                    label: t('Joined at', 'Bergabung pada'),
                    value: format(member.created_at),
                  },
                  {
                    label: t(
                      'Last membership update',
                      'Pembaruan keanggotaan terakhir',
                    ),
                    value: format(member.updated_at),
                  },
                ]}
              />
            </section>
            <section className="space-y-2">
              <h3 className="font-semibold">
                {t('Assigned team roles', 'Peran tim yang ditetapkan')}
              </h3>
              {member.roles.length ? (
                <ul className="divide-y rounded-xl border bg-card text-sm">
                  {member.roles.map((role) => (
                    <li
                      key={role.id}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3"
                    >
                      <span className="min-w-0 break-words font-medium">
                        {role.name}
                      </span>
                      {!role.active && (
                        <Badge variant="outline">
                          {t('Archived', 'Diarsipkan')}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border bg-card p-3 text-sm text-muted-foreground">
                  {t(
                    'No team roles assigned.',
                    'Belum ada peran tim yang ditetapkan.',
                  )}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {t(
                  'Information is limited to this team.',
                  'Informasi terbatas pada tim ini.',
                )}
              </p>
            </section>
          </div>
        )}
      </AccessLoadState>
    </AccountInspector>
  )
}
