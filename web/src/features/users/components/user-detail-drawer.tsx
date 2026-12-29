import { useEffect, useRef, useState } from 'react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  ChevronRight,
  LogOut,
  Plus,
  UserRoundCheck,
  UserRoundX,
} from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetBody,
} from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  AccessIdentity,
  AccessLoadState,
  AccountState,
} from '@/features/access-management/components/access-presentation'
import { useAccessDate } from '@/features/access-management/components/access-date'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import {
  getUser,
  revokeUserSessions,
  updateUserStatus,
  type UserDetail,
} from '../api/users-client'
import { UserAccessAssignFlow } from './user-access-assign-flow'
import { TeamStateFlow } from '@/features/teams/components/team-state-flow'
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
    client = useQueryClient()
  const query = useQuery({
    queryKey: ['user-admin', accountId, 'detail', userId],
    queryFn: ({ signal }) => getUser(userId, signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const openingFocus = useRef<HTMLDivElement>(null)
  const denied = accessDenied(query.error)
  useEffect(() => {
    if (denied) queueMicrotask(onClose)
  }, [denied, onClose])
  if (denied) return null
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent
        presentation="inspector"
        size="xl"
        className="min-w-0 gap-0 [&>[data-slot=sheet-close]]:size-11"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          openingFocus.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          if (onRestoreFocus) {
            event.preventDefault()
            requestAnimationFrame(onRestoreFocus)
          }
        }}
      >
        <SheetHeader
          ref={openingFocus}
          tabIndex={-1}
          className="min-h-20 justify-center border-b pr-14 outline-none"
        >
          <SheetTitle className={query.data ? 'sr-only' : undefined}>
            {query.data?.user.name ?? t('Account details', 'Detail akun')}
          </SheetTitle>
          <SheetDescription className={query.data ? 'sr-only' : undefined}>
            {query.data?.user.email ??
              t('Account information and access', 'Informasi dan akses akun')}
          </SheetDescription>
          {query.data && (
            <AccessIdentity
              name={query.data.user.name}
              secondary={query.data.user.email}
              verified={query.data.user.email_verified}
              presence={{ state: query.data.user.presence }}
              wrap
              tertiary={'@' + query.data.user.username}
            />
          )}
        </SheetHeader>
        <SheetBody className="bg-muted/25 py-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <AccessLoadState
            loading={query.isPending}
            error={query.error}
            onRetry={() => void query.refetch()}
          >
            {query.data && (
              <UserDetailContent
                key={userId}
                detail={query.data}
                authorityReady={query.isSuccess && !query.isFetching}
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
        </SheetBody>
      </SheetContent>
    </Sheet>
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
  const [action, setAction] = useState<
    'roles' | 'activate' | 'deactivate' | 'revoke' | null
  >(null)
  const close = () => setAction(null)
  const saved = async () => {
    close()
    await onSaved()
  }
  const manage =
      detail.can_manage && session.capabilities.includes('users.manage'),
    assign =
      (detail.can_assign && session.capabilities.includes('users.assign')) ||
      (detail.user.id !== accountId &&
        detail.user.team_count !== null &&
        detail.user.email_verified &&
        detail.user.status === 'active' &&
        session.capabilities.includes('teams.view') &&
        session.capabilities.includes('teams.members.manage') &&
        session.capabilities.includes('admin.console.enter'))
  const lostAction = action === 'roles' ? !assign : !!action && !manage
  useEffect(() => {
    if (lostAction) queueMicrotask(() => setAction(null))
  }, [lostAction])
  return (
    <div className="min-w-0 space-y-4">
      <Tabs
        defaultValue="overview"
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
            <dl className="divide-y rounded-xl border bg-card text-sm">
              {[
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
                  label: t('Member since', 'Anggota sejak'),
                  value: format(user.created_at),
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3 p-3"
                >
                  <dt className="text-muted-foreground">{item.label}</dt>
                  <dd className="min-w-0 break-words font-medium">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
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
      {action === 'roles' && assign && (
        <UserAccessAssignFlow
          accountId={accountId}
          authorityReady={authorityReady}
          detail={detail}
          onClose={close}
          onSaved={saved}
        />
      )}
      {action && action !== 'roles' && manage && (
        <TeamStateFlow
          accountId={accountId}
          authorityReady={authorityReady}
          title={
            action === 'revoke'
              ? t('Revoke sessions', 'Cabut sesi')
              : action === 'activate'
                ? t('Activate account', 'Aktifkan akun')
                : t('Deactivate account', 'Nonaktifkan akun')
          }
          description={
            action === 'revoke'
              ? t(
                  'Sign this account out of its current sessions.',
                  'Keluarkan akun ini dari sesinya saat ini.',
                )
              : action === 'activate'
                ? t(
                    'Restore access eligibility. Existing roles still determine permissions.',
                    'Pulihkan kelayakan akses. Peran yang ada tetap menentukan izin.',
                  )
                : t(
                    'Prevent sign-in and revoke current sessions.',
                    'Cegah proses masuk dan cabut sesi saat ini.',
                  )
          }
          target={user.name}
          destructive={action !== 'activate'}
          onClose={close}
          onCommit={(reason) =>
            action === 'revoke'
              ? revokeUserSessions(user.id, {
                  version: user.access_revision,
                  reason,
                })
              : updateUserStatus(user.id, {
                  version: user.access_revision,
                  active: action === 'activate',
                  reason,
                })
          }
          onSaved={saved}
        />
      )}
    </div>
  )
}
