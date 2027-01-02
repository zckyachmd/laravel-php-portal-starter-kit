import { useNativeNotificationIntent } from '@/features/account/components/use-native-notification-intent'
import { useChatAlertRouting } from '@/features/chat/use-chat-alert-routing'
import { useForegroundNotifications } from './use-foreground-notifications'
import { announcementManagementRouteKind } from '@/features/announcements/announcement-management-path'
import type { ChatNoticeQuickOpen } from '../api/notification-action-state'
import { useAnnouncementManagementAccess } from '@/features/announcements/hooks/use-announcement-management-access'
import { Button } from '@/components/ui/button'
import { useFloatingChat } from '@/features/chat/floating-chat-preference'
import { ChatMiniPanel } from '@/features/chat/components/chat-mini-panel'
import { usePortalPushMenuControl } from '@/features/account/components/use-portal-push-menu-control'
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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Megaphone, Boxes, MessageSquare } from 'lucide-react'
import { getAnnouncementSettings } from '@/features/announcements/api/announcement-client'
import { getChatSettings } from '@/features/chat/api/chat-settings-client'
import { addonSettingsAvailable } from '@/features/modules/addon-registry-contract'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { UserRound, SlidersHorizontal, ShieldCheck, LogOut } from 'lucide-react'
import { PortalShell } from '@/components/shared/portal-shell'
import {
  eligibleChatWorkspaces,
  withCommunicationNavigation,
} from '@/components/shared/addon-navigation'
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
  const [floatingChat] = useFloatingChat(id)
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
  const quickChatOpen = useRef<ChatNoticeQuickOpen | null>(null)
  const inbox = useAccountInbox(
    id,
    activeIdentity,
    query.data?.timezone,
    () => navigate({ to: '/account/security' }),
    { kind: 'console' },
    quickChatOpen,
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
  const baseGroups =
    navigation.data && !navigation.isError
      ? projectAuthorizedNavigation(navigation.data, session.capabilities, t)
      : protectedNavigationFallback(session.capabilities, t)
  const notificationAuthIdentity = authBoundaryIdentity(session)
  const announcementSettingsRequired =
    !!id && session.capabilities.includes('settings.announcements.view')
  const chatSettingsRequired =
    !!id &&
    session.capabilities.includes('settings.chat.view') &&
    session.chat_access?.settings === true
  const announcementSettings = useQuery({
    queryKey: ['news', id, 'policy', notificationAuthIdentity],
    queryFn: ({ signal }) => getAnnouncementSettings(signal),
    enabled: announcementSettingsRequired,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const chatSettings = useQuery({
    queryKey: ['chat', id, 'settings', notificationAuthIdentity],
    queryFn: ({ signal }) => getChatSettings(signal),
    enabled: chatSettingsRequired,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const {
    allowed: canManageAnnouncement,
    pending: announcementManagementPending,
  } = useAnnouncementManagementAccess()
  const navigationPending =
    navigation.isPending ||
    workspaceList.isPending ||
    announcementManagementPending ||
    (announcementSettingsRequired && announcementSettings.isPending) ||
    (chatSettingsRequired && chatSettings.isPending)
  const canAnnouncementSettings =
    session.capabilities.includes('settings.announcements.view') &&
    announcementSettings.isSuccess &&
    !announcementSettings.isError &&
    addonSettingsAvailable({
      enabled: announcementSettings.data.policy.enabled,
      deploymentAvailable: announcementSettings.data.deploymentAvailable,
      canView: announcementSettings.data.capabilities.canView,
    })
  const canChatSettings =
    session.capabilities.includes('settings.chat.view') &&
    session.chat_access?.settings === true &&
    chatSettings.isSuccess &&
    !chatSettings.isError &&
    addonSettingsAvailable({
      enabled: chatSettings.data.descriptor.state === 'enabled',
      deploymentAvailable: chatSettings.data.descriptor.deployment_available,
      canView: chatSettings.data.descriptor.can_view_settings,
    })
  const chatWorkspaces = eligibleChatWorkspaces(
    workspaceOptions,
    session.chat_access?.teams,
  )
  const canChat =
    session.chat_access?.application === true || chatWorkspaces.length > 0
  const chatUnread = useChatAlertRouting({
    identity: authBoundaryIdentity(session),
    scopes: session.chat_access?.application
      ? ['app']
      : canChat
        ? (session.chat_access?.teams ?? [])
        : [],
  })
  useForegroundNotifications(
    id ? authBoundaryIdentity(session) : '',
    {
      kind: 'console',
      chatScopes: [
        ...(session.chat_access?.application ? ['app'] : []),
        ...chatWorkspaces.map((workspace) => workspace.id),
      ],
    },
    quickChatOpen,
  )
  const notificationOpenRequest = useNativeNotificationIntent(
    id ? authBoundaryIdentity(session) : '',
    () => {
      if (session.chat_access?.application || session.chat_access?.teams.length)
        void navigate({ to: '/chat', search: {} })
      else
        notifyPortal({
          title: t('Chat unavailable here', 'Chat tidak tersedia di sini'),
          description: t(
            'Open Chat from an authorized workspace.',
            'Buka Chat dari ruang kerja yang diizinkan.',
          ),
          variant: 'info',
          operationId: 'chat.native-unavailable',
        })
    },
  )
  const communicationItems = [
    ...(canManageAnnouncement
      ? [
          {
            id: '/announcements/manage',
            label: t('Announcements', 'Pengumuman'),
            icon: Megaphone,
          },
        ]
      : []),
    ...(canChat
      ? [{ id: '/chat', label: t('Chat', 'Chat'), icon: MessageSquare }]
      : []),
  ]
  const groups = withCommunicationNavigation(
    baseGroups,
    communicationItems,
    '/dashboard',
    t,
  )
  if (canAnnouncementSettings || canChatSettings) {
    const moduleSettings = {
      id: 'settings-addon-modules',
      label: t('Modules', 'Modul'),
      icon: Boxes,
      children: [
        ...(canAnnouncementSettings
          ? [
              {
                id: '/settings/modules/announcements',
                label: t('Announcements', 'Pengumuman'),
                icon: Megaphone,
              },
            ]
          : []),
        ...(canChatSettings
          ? [
              {
                id: '/settings/modules/chat',
                label: t('Chat', 'Chat'),
                icon: MessageSquare,
              },
            ]
          : []),
      ],
    }
    const settingsIndex = groups.findIndex((group) =>
      group.items.some((item) => item.id === 'navigation-folder:settings'),
    )
    if (settingsIndex >= 0) {
      const group = groups[settingsIndex]!
      groups[settingsIndex] = {
        ...group,
        items: group.items.map((item) =>
          item.id === 'navigation-folder:settings'
            ? { ...item, children: [...(item.children ?? []), moduleSettings] }
            : item,
        ),
      }
    } else
      groups.push({
        id: 'navigation-group:addon-settings',
        label: t('System', 'Sistem'),
        items: [
          {
            id: 'navigation-folder:settings',
            label: t('Settings', 'Pengaturan'),
            icon: SlidersHorizontal,
            children: [moduleSettings],
          },
        ],
      })
  }
  const commandGroups = [
    ...groups,
    { label: t('My account', 'Akun saya'), items: accountItems },
  ]
  function go(to: string) {
    switch (to) {
      case '/chat':
        if (canChat) void navigate({ to, search: {} })
        break
      case '/settings/modules/chat':
        if (canChatSettings) void navigate({ to })
        break
      case '/dashboard':
      case '/settings/application':
      case '/settings/operations':
      case '/settings/authentication':
      case '/settings/access-registration':
      case '/modules':
      case '/logs':
      case '/analytics':
      case '/email-delivery':
      case '/teams':
      case '/roles':
      case '/users':
        if (canNavigateRegisteredPath(to, session.capabilities))
          void navigate({ to })
        break
      case '/announcements/manage':
        if (canManageAnnouncement)
          void navigate({ to: '/announcements/manage' })
        break
      case '/settings/modules/announcements':
        if (canAnnouncementSettings)
          void navigate({ to: '/settings/modules/announcements' })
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
      notificationOpenRequest={notificationOpenRequest}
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
      topbarControls={
        !floatingChat &&
        canChat && (
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={t('Open Chat', 'Buka Chat')}
            onClick={() => void navigate({ to: '/chat', search: {} })}
          >
            <MessageSquare aria-hidden="true" />
            {chatUnread > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] text-primary-foreground">
                {chatUnread > 99 ? '99+' : chatUnread}
              </span>
            )}
          </Button>
        )
      }
      floatingAccessory={(visible) => (
        <ChatMiniPanel
          unreadCount={chatUnread}
          key={authBoundaryIdentity(session)}
          visible={floatingChat && visible && path !== '/chat'}
          noticeOpenRef={quickChatOpen}
          application={session.chat_access?.application === true}
          teams={chatWorkspaces}
          openFull={(team, conversation, kind) =>
            void navigate({ to: '/chat', search: { team, conversation, kind } })
          }
        />
      )}
      navigationPending={navigationPending}
      groups={navigationPending ? [] : groups}
      commandGroups={
        navigationPending
          ? [{ label: t('My account', 'Akun saya'), items: accountItems }]
          : commandGroups
      }
      active={
        isTeamDetailPath(path)
          ? '/teams'
          : announcementManagementRouteKind(path)
            ? '/announcements/manage'
            : path
      }
      breadcrumbRoot={
        path === '/settings/modules/announcements' ||
        path === '/settings/modules/chat'
          ? t('Settings', 'Pengaturan')
          : path === '/email-delivery'
            ? t('Communication', 'Komunikasi')
            : path === '/logs' || path === '/analytics'
              ? t('Operations', 'Operasi')
              : t('Workspace', 'Ruang kerja')
      }
      breadcrumbLabel={
        path === '/settings/modules/announcements'
          ? t('Modules / Announcements', 'Modul / Pengumuman')
          : path === '/settings/modules/chat'
            ? t('Modules / Chat', 'Modul / Chat')
            : announcementManagementRouteKind(path)
              ? t('Announcements', 'Pengumuman')
              : path === '/announcements'
                ? t('Announcements', 'Pengumuman')
                : activeAccount
                  ? activeAccount.id === '/account/profile'
                    ? activeAccount.label
                    : t('My account', 'Akun saya') + ' / ' + activeAccount.label
                  : (projectedNavigationLabel(groups, path) ??
                    registeredNavigationLabel(path, t))
      }
      onNavigate={go}
      translate={t}
      workspace={
        !navigationPending && workspaceOptions !== undefined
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
