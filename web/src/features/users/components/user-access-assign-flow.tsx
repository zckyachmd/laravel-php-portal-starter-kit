import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessTargetSummary } from '@/features/access-management/components/offer-summary'
import {
  SearchableOptionSelect,
  type SelectOption,
} from '@/components/shared/option-select'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { getTeam, getTeams } from '@/features/teams/api/teams-client'
import { TeamMemberFlow } from '@/features/teams/components/team-member-flow'
import { UserAppRoleFlow } from './user-app-role-flow'
import type { UserDetail } from '../api/users-client'
export function UserAccessAssignFlow({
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
    session = useSessionIdentity()
  const canApp =
    detail.can_assign && session.capabilities.includes('users.assign')
  const canTeam =
    detail.user.id !== accountId &&
    detail.user.team_count !== null &&
    detail.user.email_verified &&
    detail.user.status === 'active' &&
    session.capabilities.includes('teams.view') &&
    session.capabilities.includes('teams.members.manage') &&
    session.capabilities.includes('admin.console.enter')
  const [scope, setScope] = useState<'app' | 'team'>(canApp ? 'app' : 'team'),
    [teamSearch, setTeamSearch] = useState(''),
    [teamOption, setTeamOption] = useState<SelectOption>(),
    [stage, setStage] = useState(false)
  const teamId = teamOption?.value ?? ''
  const search = teamSearch
  const teams = useFilteredQuery({
    filterScope: [accountId, 'user-assignment-picker'],
    queryKey: ['team-admin', accountId, 'user-assignment-choices', search],
    queryFn: ({ signal }) =>
      getTeams(
        { search, status: 'active', sort: 'name', direction: 'asc', page: 1 },
        signal,
      ),
    enabled: canTeam && scope === 'team' && !stage,
    retry: false,
    staleTime: 0,
  })
  const team = useQuery({
    queryKey: ['team-admin', accountId, teamId, 'user-assignment-target'],
    queryFn: ({ signal }) => getTeam(teamId, signal),
    enabled: canTeam && scope === 'team' && !!teamId,
    retry: false,
    staleTime: 0,
  })
  const eligible =
    scope === 'app'
      ? canApp
      : canTeam &&
        team.isSuccess &&
        team.data.active &&
        team.data.capabilities.manage_members &&
        !accessDenied(teams.error) &&
        !!teamOption
  if (stage && scope === 'app' && canApp)
    return (
      <UserAppRoleFlow
        accountId={accountId}
        authorityReady={authorityReady}
        detail={detail}
        onClose={onClose}
        onSaved={onSaved}
      />
    )
  if (
    stage &&
    scope === 'team' &&
    canTeam &&
    team.isSuccess &&
    team.data.active &&
    !accessDenied(teams.error) &&
    team.data.capabilities.manage_members
  )
    return (
      <TeamMemberFlow
        accountId={accountId}
        authorityReady={authorityReady && !team.isFetching && !teams.isFetching}
        team={team.data}
        recipient={{
          id: detail.user.id,
          name: detail.user.name,
          username: detail.user.username,
        }}
        globalDirectory
        onClose={onClose}
        onSaved={onSaved}
      />
    )
  return (
    <AccessActionDialog
      title={t('Assign access', 'Tetapkan akses')}
      description={t(
        'Choose application access or membership in one exact team.',
        'Pilih akses aplikasi atau keanggotaan pada satu tim tertentu.',
      )}
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={teams.error ?? team.error}
      disabled={
        !eligible || !authorityReady || (scope === 'team' && team.isFetching)
      }
      onClose={onClose}
      onSubmit={() => setStage(true)}
    >
      <AccessTargetSummary
        target={{
          label: t('Target account', 'Akun target'),
          name: detail.user.name,
          account: {
            secondary: detail.user.email,
            verified: detail.user.email_verified,
          },
        }}
      />
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium">
          {t('Access scope', 'Cakupan akses')}
        </legend>
        <RadioGroup
          aria-label={t('Access scope', 'Cakupan akses')}
          value={scope}
          className="grid-cols-1 sm:grid-cols-2"
          onValueChange={(v) => {
            if (v === 'app' || v === 'team') {
              setScope(v)
              setTeamSearch('')
              setTeamOption(undefined)
            }
          }}
        >
          {[
            ...(canApp
              ? [
                  {
                    id: 'app',
                    title: t('Application role', 'Peran aplikasi'),
                    description: t(
                      'Application-wide access',
                      'Akses seluruh aplikasi',
                    ),
                  },
                ]
              : []),
            ...(canTeam
              ? [
                  {
                    id: 'team',
                    title: t('Team role', 'Peran tim'),
                    description: t(
                      'Access to one selected team',
                      'Akses pada satu tim tertentu',
                    ),
                  },
                ]
              : []),
          ].map((choice) => (
            <Label
              key={choice.id}
              htmlFor={'assignment-scope-' + choice.id}
              className={cn(
                'flex min-h-16 min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal hover:bg-muted/40',
                scope === choice.id && 'border-primary/40 bg-primary/5',
              )}
            >
              <RadioGroupItem
                id={'assignment-scope-' + choice.id}
                value={choice.id}
                className="mt-0.5"
              />
              <span className="min-w-0 space-y-1">
                <span className="block font-medium break-words">
                  {choice.title}
                </span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  {choice.description}
                </span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      </fieldset>
      {scope === 'team' && (
        <SearchableOptionSelect
          label={t('Team', 'Tim')}
          value={teamId}
          options={
            teams.isSuccess && !teams.isFetching
              ? teams.data.items.map((item) => ({
                  value: item.id,
                  label: item.name,
                }))
              : []
          }
          disabled={!authorityReady}
          allowClear
          responsiveSheet
          remoteSearch={{
            onQueryChange: setTeamSearch,
            pending: teams.isPending || teams.isFetching,
            selectedOption: teamOption,
            loadingLabel: t('Searching teams…', 'Mencari tim…'),
          }}
          messages={{
            select: t('Select a team', 'Pilih tim'),
            search: t('Search teams…', 'Cari tim…'),
            clear: t('Clear', 'Hapus'),
            clearSearch: t('Clear search', 'Hapus pencarian'),
            current: t('Current selection', 'Pilihan saat ini'),
            empty: t(
              'No matching active teams.',
              'Tidak ada tim aktif yang cocok.',
            ),
            count: (count) =>
              t(count + (count === 1 ? ' team' : ' teams'), count + ' tim'),
          }}
          onChange={(id) => {
            if (!id) return setTeamOption(undefined)
            if (!teams.isSuccess || teams.isFetching) return
            const item = teams.data.items.find(
              (candidate) => candidate.id === id,
            )
            if (item) setTeamOption({ value: item.id, label: item.name })
          }}
        />
      )}
      <div className="rounded-lg border bg-muted/25 p-3 text-sm">
        <p className="text-xs text-muted-foreground">
          {t('Recipient', 'Penerima')}
        </p>
        <p className="font-medium break-words">{detail.user.name}</p>
        <p className="text-muted-foreground break-all">{detail.user.email}</p>
      </div>
    </AccessActionDialog>
  )
}
