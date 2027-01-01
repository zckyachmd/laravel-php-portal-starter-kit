import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '@/components/ui/skeleton'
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
import { useTeamMemberEditor } from '@/features/teams/components/use-team-member-editor'
import { useUserAppRoleEditor } from './user-app-role-flow'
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
    [teamOption, setTeamOption] = useState<SelectOption>()
  const scopeId = useId()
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
    enabled: canTeam && scope === 'team',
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
  const eligibleTeam =
    canTeam &&
    scope === 'team' &&
    team.isSuccess &&
    team.data.id === teamId &&
    team.data.active &&
    team.data.capabilities.manage_members &&
    !accessDenied(teams.error)
      ? team.data
      : undefined
  const app = useUserAppRoleEditor({
    accountId,
    authorityReady: authorityReady && canApp,
    detail,
    onSaved,
  })
  const membership = useTeamMemberEditor({
    accountId,
    authorityReady: authorityReady && !team.isFetching && !teams.isFetching,
    team: eligibleTeam,
    recipient: {
      id: detail.user.id,
      name: detail.user.name,
      username: detail.user.username,
    },
    globalDirectory: true,
    inline: true,
    onClose,
    onSaved,
  })
  const activeReview =
    scope === 'app' && canApp
      ? app.review
      : scope === 'team' && eligibleTeam
        ? membership.review
        : null
  if (activeReview) return activeReview
  const ready =
    scope === 'app'
      ? canApp && app.ready
      : !!eligibleTeam && !membership.action.disabled
  return (
    <AccessActionDialog
      title={t('Assign access', 'Tetapkan akses')}
      description={t(
        'Choose application access or membership in one exact team.',
        'Pilih akses aplikasi atau keanggotaan pada satu tim tertentu.',
      )}
      submitLabel={t('Review changes', 'Tinjau perubahan')}
      busy={false}
      error={
        scope === 'app'
          ? app.error
          : (teams.error ?? team.error ?? membership.action.error)
      }
      disabled={!authorityReady || !ready}
      onClose={onClose}
      onSubmit={() => {
        if (scope === 'app') app.startReview()
        else membership.action.onSubmit()
      }}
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
          disabled={!authorityReady}
          className="grid-cols-2 gap-2"
          onValueChange={(v) => {
            if ((v === 'app' || v === 'team') && v !== scope) {
              app.reset()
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
                  },
                ]
              : []),
            ...(canTeam
              ? [
                  {
                    id: 'team',
                    title: t('Team role', 'Peran tim'),
                  },
                ]
              : []),
          ].map((choice) => (
            <Label
              key={choice.id}
              htmlFor={scopeId + '-' + choice.id}
              className={cn(
                'flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2 py-2 font-normal hover:bg-muted/40 sm:px-3',
                scope === choice.id && 'border-primary/40 bg-primary/5',
              )}
            >
              <RadioGroupItem
                id={scopeId + '-' + choice.id}
                value={choice.id}
                className="shrink-0"
              />
              <span className="min-w-0 text-xs font-medium break-words sm:text-sm">
                {choice.title}
              </span>
            </Label>
          ))}
        </RadioGroup>
      </fieldset>
      {scope === 'team' && canTeam && (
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
      {scope === 'app' && canApp && app.fields}
      {scope === 'team' &&
        canTeam &&
        teamId &&
        (team.isFetching || team.isPending) && (
          <div role="status" className="space-y-2">
            <span className="sr-only">
              {t('Checking team access…', 'Memeriksa akses tim…')}
            </span>
            <Skeleton className="h-11 w-full" />
          </div>
        )}
      {scope === 'team' && eligibleTeam && !team.isFetching && (
        <>
          <p className="text-sm text-muted-foreground">
            {membership.action.description}
          </p>
          {membership.action.children}
        </>
      )}
      {scope === 'team' &&
        teamId &&
        team.isSuccess &&
        !team.isFetching &&
        !eligibleTeam && (
          <p role="status" className="text-sm text-muted-foreground">
            {t(
              'You cannot manage membership for this team.',
              'Anda tidak dapat mengelola keanggotaan tim ini.',
            )}
          </p>
        )}
    </AccessActionDialog>
  )
}
