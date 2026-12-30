import { usePortalPushMenuControl } from '@/features/account/components/portal-push-preferences'
import { OwnAvatar } from './own-avatar'
import {
  useWorkspaceList,
  workspaceInitials,
  workspaceSubtitle,
} from '@/features/team-workspace/workspace-queries'
import { consoleWorkspaceOptions } from '@/features/team-workspace/workspace-state'
import { isTeamDetailPath } from '@/features/access-management/route-state'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useRouterState, useNavigate, useRouter } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { UserRound, SlidersHorizontal, ShieldCheck, LogOut } from 'lucide-react'
import { PortalShell } from '@/components/shared/portal-shell'
import {
  canNavigateRegisteredPath,
  projectAuthorizedNavigation,
  projectedNavigationLabel,
  protectedNavigationFallback,
  registeredNavigationLabel,
  useAuthorizedNavigation,
} from '../api/authorized-navigation'
import {
  useAuthAction,
  useLogout,
  useAuthLanguage,
  useSessionIdentity,
} from '@/features/auth'
import { notifyPortal } from '@/components/shared/notify-portal'
import { requestContextSwitch } from '@/features/team-workspace/context-switch-feedback'
import { consolePreparation } from '@/features/team-workspace/route-read-preparation'
import { PortalReleaseHealth } from '@/features/health'
import { useTheme } from '@/lib/theme-context'
import { BrandMark } from '@/features/settings/components/branding-media'
import { draftBrandUrl } from '@/features/settings/components/brand-assets'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { revealAppearance } from '@/lib/appearance-transition'
import { useAccountInbox } from './use-account-inbox'
import { useAccountPreferences } from '../api/account-queries'
import { updatePreferences } from '../api/account-client'
import type { AccountPreferences } from '@/services/api/generated/accountPreferences'

export function AuthenticatedPortalShell({
  children,
}: {
  children: ReactNode
}) {
  const [year] = useState(() => new Date().getFullYear())
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const activeIdentity = useRef(id)
  useLayoutEffect(() => {
    activeIdentity.current = id
    return () => {
      activeIdentity.current = ''
    }
  }, [id])
  const query = useAccountPreferences(id)
  const descriptor = useApplicationDescriptor()
  const client = useQueryClient()
  const { setAccountLanguage, t } = useAuthLanguage()
  const { setAccountTheme } = useTheme()
  const action = useAuthAction()
  const signout = useLogout()
  // Keep the chrome aligned with the actual committed outlet during lazy navigation.
  const path = useRouterState({
    select: (state) =>
      state.matches.at(-1)?.pathname ?? state.location.pathname,
  })
  const navigate = useNavigate()
  const router = useRouter()
  const notificationControls = usePortalPushMenuControl()
  const inbox = useAccountInbox(
    id,
    activeIdentity,
    query.data?.timezone,
    () => void navigate({ to: '/account/security' }),
  )
  const user = session.user
  const initials =
    user?.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join('') || 'P'
  const accountItems = [
    {
      id: '/account/profile',
      label: t('My account', 'Akun saya'),
      icon: UserRound,
    },
    {
      id: '/account/preferences',
      label: t('Preferences', 'Preferensi'),
      icon: SlidersHorizontal,
    },
    {
      id: '/account/security',
      label: t('Security', 'Keamanan'),
      icon: ShieldCheck,
    },
  ]
  const workspaceList = useWorkspaceList()
  const workspaceOptions = consoleWorkspaceOptions(workspaceList)
  const consoleContext = {
    id: 'console',
    name: t('Admin Console', 'Konsol Admin'),
    initials: '',
    kind: 'console' as const,
  }
  const routePreparation = useRouterState({
    select: (state) => state.matches.at(-1)?.loaderData,
  })
  const prepared = consolePreparation(routePreparation, session)
  const navigation = useAuthorizedNavigation(id, prepared?.navigation)
  const groups =
    navigation.data && !navigation.isError
      ? projectAuthorizedNavigation(navigation.data, session.capabilities, t)
      : protectedNavigationFallback(session.capabilities, t)
  const commandGroups = [
    ...groups,
    { label: t('My account', 'Akun saya'), items: accountItems },
  ]
  function go(to: string) {
    switch (to) {
      case '/dashboard':
      case '/settings/application':
      case '/settings/operations':
      case '/settings/authentication':
      case '/settings/access-registration':
      case '/modules':
      case '/logs':
      case '/analytics':
      case '/teams':
      case '/roles':
      case '/users':
        if (canNavigateRegisteredPath(to, session.capabilities))
          void navigate({ to })
        break
      case '/guide':
      case '/account/profile':
      case '/account/preferences':
      case '/account/security':
        void navigate({ to })
        break
    }
  }
  function save(change: Partial<AccountPreferences>, origin?: HTMLElement) {
    const current = client.getQueryData<AccountPreferences>([
      'account',
      id,
      'preferences',
    ])
    if (!current || query.isError) return
    void action.run(
      async () => {
        await client.cancelQueries({ queryKey: ['account', id, 'preferences'] })
        const next = await updatePreferences({ ...current, ...change })
        const apply = () => {
          if (activeIdentity.current !== id || !id) return
          setAccountLanguage(next.locale)
          setAccountTheme(next.appearance)
          client.setQueryData(['account', id, 'preferences'], next)
        }
        if (origin?.isConnected) revealAppearance(origin, apply)
        else apply()
      },
      () =>
        notifyPortal({
          operationId: 'account.appearance',
          title: t('Could not save appearance', 'Tampilan gagal disimpan'),
          variant: 'error',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        }),
    )
  }
  const preferenceDisabled = !query.data || query.isError || action.busy
  const activeAccount = accountItems.find(
    (item) => item.id === path || path.startsWith(item.id + '/'),
  )
  return (
    <PortalShell
      key={session.user?.id}
      shortcutAccountId={session.user?.id}
      brand={{
        title: descriptor.data?.name ?? 'Portal',
        mark: (
          <BrandMark
            src={draftBrandUrl('logo', undefined, descriptor.data?.brand?.logo)}
          />
        ),
        tagline:
          descriptor.data?.tagline ??
          t('Member workspace', 'Ruang kerja anggota'),
      }}
      groups={groups}
      commandGroups={commandGroups}
      active={isTeamDetailPath(path) ? '/teams' : path}
      breadcrumbRoot={
        path === '/logs' || path === '/analytics'
          ? t('Operations', 'Operasi')
          : t('Workspace', 'Ruang kerja')
      }
      breadcrumbLabel={
        activeAccount
          ? activeAccount.id === '/account/profile'
            ? activeAccount.label
            : t('My account', 'Akun saya') + ' / ' + activeAccount.label
          : (projectedNavigationLabel(groups, path) ??
            registeredNavigationLabel(path, t))
      }
      onNavigate={go}
      translate={t}
      workspace={
        workspaceOptions !== undefined
          ? {
              selected: consoleContext,
              options: [
                consoleContext,
                ...workspaceOptions.map((team) => ({
                  id: team.id,
                  name: team.name,
                  initials: workspaceInitials(team.name),
                  iconKey: team.icon,
                  subtitle: workspaceSubtitle(team, t),
                })),
              ],
              onChange: (id) => {
                if (workspaceOptions.some((team) => team.id === id))
                  void requestContextSwitch(
                    session.user?.id ?? '',
                    id,
                    '/workspace/' + id,
                    () =>
                      navigate({
                        to: '/workspace/$teamId',
                        params: { teamId: id },
                      }),
                    () => router.state.location.pathname,
                  )
              },
            }
          : undefined
      }
      guide={{
        onKeyboardShortcuts: () =>
          void navigate({
            to: '/guide',
            search: { topic: 'keyboard-shortcuts' },
          }),
        label: t('Guide', 'Panduan'),
        onOpen: () => go('/guide'),
        active: path === '/guide',
      }}
      appearanceDisabled={preferenceDisabled}
      onAppearanceChange={(appearance, origin) => save({ appearance }, origin)}
      inbox={inbox}
      notificationControls={notificationControls}
      onNotificationSettings={() => go('/account/preferences')}
      account={{
        name: user?.name ?? t('Account', 'Akun'),
        initials,
        avatar: user?.avatar_revision ? (
          <OwnAvatar
            name={user.name}
            revision={user.avatar_revision}
            className="size-full overflow-hidden rounded-[inherit]"
          />
        ) : undefined,
        actions: [
          ...accountItems.map((item) => ({
            label: item.label,
            icon: item.icon,
            onSelect: () => go(item.id),
          })),
          {
            label: t('Sign out', 'Keluar'),
            icon: LogOut,
            danger: true,
            onSelect: signout,
          },
        ],
      }}
      footer={
        <>
          <span>
            {'© ' +
              year +
              ' ' +
              (descriptor.data?.name ?? 'Portal') +
              '. ' +
              t('All rights reserved.', 'Hak cipta dilindungi.')}
          </span>
          <PortalReleaseHealth translate={t} />
        </>
      }
    >
      {children}
    </PortalShell>
  )
}
