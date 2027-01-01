import {
  presencePresentation,
  presenceStatusLabel,
} from '@/features/realtime/presence-state'
import {
  InspectorIdentityLoading,
  InspectorLoadingSkeleton,
} from '@/components/shared/page-loading-skeleton'
import {
  canAssignUserAccess,
  canRecoverUserFactor,
  canRunUserShortcut,
  type UserShortcutAction,
} from '../user-action-availability'
import { useEffect, useState } from 'react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  ChevronRight,
  ShieldAlert,
  KeyRound,
  LogOut,
  Plus,
  UserRoundCheck,
  UserRoundX,
} from 'lucide-react'
import {
  AccountInspector,
  InspectorFacts,
} from '@/features/access-management/components/account-inspector'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  AccessIdentity,
  AccessLoadState,
  AccountState,
} from '@/features/access-management/components/access-presentation'
import { useAccessDate } from '@/features/access-management/components/access-date'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { getUser, type UserDetail } from '../api/users-client'
import { UserActionFlow } from './user-action-flow'
export function UserDetailDrawer({
  userId,
  accountId,
  onClose,
  onOpenTeam,
  onRestoreFocus,
}: {
  userId: string
  accountId: string
  onClose: () => void
  onOpenTeam?: (id: string) => void
  onRestoreFocus?: () => void
}) {
  const { t } = useAuthLanguage(),
    client = useQueryClient(),
    formatPresence = useAccessDate()
  const query = useQuery({
    queryKey: ['user-admin', accountId, 'detail', userId],
    queryFn: ({ signal }) => getUser(userId, signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const denied = accessDenied(query.error)
  useEffect(() => {
    if (denied) queueMicrotask(onClose)
  }, [denied, onClose])
  if (denied) return null
  return (
    <AccountInspector
      title={query.data?.user.name ?? t('Account details', 'Detail akun')}
      description={
        query.data?.user.email ??
        t('Account information and access', 'Informasi dan akses akun')
      }
      identity={
        query.isPending ? (
          <InspectorIdentityLoading />
        ) : (
          query.data && (
            <AccessIdentity
              name={query.data.user.name}
              secondary={query.data.user.email}
              verified={query.data.user.email_verified}
              presence={presencePresentation(
                query.data.user.presence,
                query.data.user.presence_last_seen_at,
                formatPresence,
                t,
              )}
              wrap
              tertiary={'@' + query.data.user.username}
            />
          )
        )
      }
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
    >
      <AccessLoadState
        loading={query.isPending}
        fallback={
          <InspectorLoadingSkeleton
            label={t('Loading account details', 'Memuat detail akun')}
          />
        }
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {query.data && (
          <UserDetailContent
            key={userId}
            detail={query.data}
            authorityReady={
              query.isSuccess && query.isFetchedAfterMount && !query.isFetching
            }
            accountId={accountId}
            onOpenTeam={onOpenTeam}
            onSaved={async () => {
              await client.invalidateQueries({
                queryKey: ['user-admin', accountId],
              })
              await client.invalidateQueries({
                queryKey: ['team-admin', accountId],
              })
            }}
          />
        )}
      </AccessLoadState>
    </AccountInspector>
  )
}
function UserDetailContent({
  detail,
  authorityReady,
  accountId,
  onOpenTeam,
  onSaved,
}: {
  detail: UserDetail
  authorityReady: boolean
  accountId: string
  onOpenTeam?: (id: string) => void
  onSaved: () => Promise<void>
}) {
  const { t } = useAuthLanguage(),
    session = useSessionIdentity(),
    format = useAccessDate(),
    user = detail.user
  const [action, setAction] = useState<UserShortcutAction | null>(null)
  const [tab, setTab] = useState('overview')
  const close = () => setAction(null)
  const saved = async () => {
    close()
    await onSaved()
  }
  const manage =
    detail.can_manage && session.capabilities.includes('users.manage')
  const assign = canAssignUserAccess(
    user,
    detail.can_assign,
    accountId,
    session.capabilities,
  )
  const lostAction =
    !!action &&
    !canRunUserShortcut(action, detail, accountId, session.capabilities)
  useEffect(() => {
    if (lostAction) queueMicrotask(() => setAction(null))
  }, [lostAction])
  return (
    <div className="min-w-0 space-y-4">
      <Tabs
        value={tab}
        onValueChange={setTab}
        onPointerDownCapture={(e) => {
          e.currentTarget.dataset.inputModality = 'pointer'
        }}
        onKeyDownCapture={(e) => {
          delete e.currentTarget.dataset.inputModality
        }}
        className="group/inspector-tabs"
      >
        <div className="min-w-0 overflow-x-auto border-b">
          <TabsList
            variant="line"
            className="min-h-12 justify-start max-sm:grid max-sm:w-full max-sm:grid-cols-3"
          >
            <TabsTrigger
              value="overview"
              className="min-h-12 min-w-0 px-1 sm:px-3 group-data-[input-modality=pointer]/inspector-tabs:focus-visible:ring-0 group-data-[input-modality=pointer]/inspector-tabs:focus-visible:outline-none group-data-[input-modality=pointer]/inspector-tabs:focus-visible:border-transparent"
            >
              {t('Overview', 'Ringkasan')}
            </TabsTrigger>
            <TabsTrigger
              value="access"
              className="min-h-12 min-w-0 px-1 sm:px-3 group-data-[input-modality=pointer]/inspector-tabs:focus-visible:ring-0 group-data-[input-modality=pointer]/inspector-tabs:focus-visible:outline-none group-data-[input-modality=pointer]/inspector-tabs:focus-visible:border-transparent"
            >
              {t('Access', 'Akses')}
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="min-h-12 min-w-0 px-1 sm:px-3 group-data-[input-modality=pointer]/inspector-tabs:focus-visible:ring-0 group-data-[input-modality=pointer]/inspector-tabs:focus-visible:outline-none group-data-[input-modality=pointer]/inspector-tabs:focus-visible:border-transparent"
            >
              {t('Security', 'Keamanan')}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="overview" className="mt-3 space-y-4">
          <section className="space-y-2">
            <h3 className="font-semibold">
              {t('Account overview', 'Ringkasan akun')}
            </h3>
            <InspectorFacts
              items={[
                {
                  label: t('Account status', 'Status akun'),
                  value: <AccountState active={user.status === 'active'} />,
                },
                {
                  label: t('Email verification', 'Verifikasi email'),
                  value: user.email_verified
                    ? t('Verified', 'Terverifikasi')
                    : t('Not verified', 'Belum terverifikasi'),
                },
                {
                  label: t('Last sign-in', 'Terakhir masuk'),
                  value: format(user.last_sign_in_at),
                },
                {
                  label: t('Presence', 'Kehadiran'),
                  value: presenceStatusLabel(
                    presencePresentation(
                      user.presence,
                      user.presence_last_seen_at,
                      format,
                      t,
                    ),
                    t,
                  ),
                },
                {
                  label: t('Joined at', 'Bergabung pada'),
                  value: format(user.created_at),
                },
              ]}
            />
          </section>
          {session.capabilities.includes('users.security.recover') && (
            <section className="space-y-3 rounded-xl border bg-card p-3">
              <div className="space-y-1">
                <h3 className="text-sm font-medium">
                  {t('Security recovery', 'Pemulihan keamanan')}
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t(
                    'An independent enrolled authentication factor must remain. Protected accounts and the last factor cannot be reset here.',
                    'Faktor autentikasi independen yang terdaftar harus tetap tersedia. Akun terlindungi dan faktor terakhir tidak dapat direset di sini.',
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canRecoverUserFactor(
                  'reset-totp',
                  user,
                  accountId,
                  session.capabilities,
                ) && (
                  <Button
                    variant="outline"
                    className="min-h-11 whitespace-normal text-destructive hover:text-destructive"
                    disabled={!authorityReady}
                    onClick={() => setAction('reset-totp')}
                  >
                    <ShieldAlert aria-hidden />
                    {t('Reset authenticator', 'Reset autentikator')}
                  </Button>
                )}
                {canRecoverUserFactor(
                  'remove-passkeys',
                  user,
                  accountId,
                  session.capabilities,
                ) && (
                  <Button
                    variant="outline"
                    className="min-h-11 whitespace-normal text-destructive hover:text-destructive"
                    disabled={!authorityReady}
                    onClick={() => setAction('remove-passkeys')}
                  >
                    <KeyRound aria-hidden />
                    {t('Remove passkeys', 'Hapus passkey')}
                  </Button>
                )}
              </div>
            </section>
          )}
          {manage && (
            <section className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
              <div className="min-w-0 flex-[1_1_12rem] space-y-1">
                <h3 className="text-sm font-medium">
                  {t('Account access', 'Akses akun')}
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {user.status === 'active'
                    ? t(
                        'Prevent sign-in and revoke current sessions.',
                        'Cegah proses masuk dan cabut sesi saat ini.',
                      )
                    : t(
                        'Restore sign-in eligibility; existing grants remain authoritative.',
                        'Pulihkan kelayakan masuk; hak akses yang ada tetap berlaku.',
                      )}
                </p>
              </div>
              <Button
                variant={user.status === 'active' ? 'outline' : 'default'}
                className={
                  user.status === 'active'
                    ? 'min-h-11 whitespace-normal text-destructive hover:text-destructive'
                    : 'min-h-11 whitespace-normal'
                }
                disabled={!authorityReady}
                onClick={() =>
                  setAction(
                    user.status === 'active' ? 'deactivate' : 'activate',
                  )
                }
              >
                {user.status === 'active' ? (
                  <UserRoundX aria-hidden />
                ) : (
                  <UserRoundCheck aria-hidden />
                )}
                {user.status === 'active'
                  ? t('Deactivate account', 'Nonaktifkan akun')
                  : t('Activate account', 'Aktifkan akun')}
              </Button>
            </section>
          )}
        </TabsContent>
        <TabsContent value="access" className="mt-3 space-y-4">
          {assign && (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-[1_1_12rem]">
                <h3 className="font-semibold">
                  {t('Access assignments', 'Penetapan akses')}
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t(
                    'Manage this account’s role and team access.',
                    'Kelola akses peran dan tim akun ini.',
                  )}
                </p>
              </div>
              <Button
                className="min-h-11 w-full sm:w-auto"
                disabled={!authorityReady}
                onClick={() => setAction('roles')}
              >
                <Plus aria-hidden />
                {t('Assign access', 'Tetapkan akses')}
              </Button>
            </div>
          )}
          <section className="space-y-3 rounded-xl border bg-card p-3">
            <h3 className="font-medium">
              {t('Application roles', 'Peran aplikasi')}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {user.app_roles.map((role) => (
                <Badge key={role.id} variant="outline">
                  {role.name}
                </Badge>
              ))}
              {!user.app_roles.length && (
                <p className="text-sm text-muted-foreground">
                  {t('No application roles', 'Tidak ada peran aplikasi')}
                </p>
              )}
            </div>
          </section>
          {user.team_count !== null && (
            <section className="space-y-2 rounded-xl border bg-card p-3">
              <h3 className="font-medium">
                {t('Team memberships', 'Keanggotaan tim')}
              </h3>
              {user.memberships.map((team) => (
                <div
                  key={team.id}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <div className="min-w-0 break-words">
                    <span className="font-medium">{team.name}</span>
                    {team.team_admin && (
                      <span className="block text-xs text-muted-foreground">
                        {t('Team Admin', 'Admin Tim')}
                      </span>
                    )}
                  </div>
                  {onOpenTeam &&
                    session.capabilities.includes('teams.view') && (
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={() => onOpenTeam(team.id)}
                      >
                        {t('Open team', 'Buka tim')}
                        <ChevronRight aria-hidden />
                      </Button>
                    )}
                </div>
              ))}
              {!user.memberships.length && (
                <p className="text-sm text-muted-foreground">
                  {t('No team memberships', 'Tidak ada keanggotaan tim')}
                </p>
              )}
            </section>
          )}
        </TabsContent>
        <TabsContent value="security" className="mt-3 space-y-3">
          <section className="space-y-2">
            <h3 className="text-sm font-medium">
              {t('Sign-in methods', 'Metode masuk')}
            </h3>
            <dl className="divide-y rounded-xl border bg-card text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                <dt className="text-muted-foreground">
                  {t('Authenticator', 'Autentikator')}
                </dt>
                <dd className="font-medium">
                  {user.security.mfa_enrolled
                    ? t('Enrolled', 'Terdaftar')
                    : t('Not enrolled', 'Belum terdaftar')}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                <dt className="text-muted-foreground">
                  {t('Passkeys', 'Passkey')}
                </dt>
                <dd className="font-medium">{user.security.passkey_count}</dd>
              </div>
            </dl>
          </section>
          {manage && (
            <section className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
              <div className="min-w-0 flex-[1_1_12rem] space-y-1">
                <h3 className="text-sm font-medium">
                  {t('Active sessions', 'Sesi aktif')}
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t(
                    'Sign this account out of its current sessions.',
                    'Keluarkan akun ini dari sesinya saat ini.',
                  )}
                </p>
              </div>
              <Button
                variant="outline"
                className="min-h-11 whitespace-normal text-destructive hover:text-destructive"
                disabled={!authorityReady}
                onClick={() => setAction('revoke')}
              >
                <LogOut aria-hidden />
                {t('Revoke sessions', 'Cabut sesi')}
              </Button>
            </section>
          )}
        </TabsContent>
      </Tabs>
      {action && !lostAction && (
        <UserActionFlow
          action={action}
          accountId={accountId}
          authorityReady={authorityReady}
          detail={detail}
          onClose={close}
          onSaved={saved}
        />
      )}
    </div>
  )
}
