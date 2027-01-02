import { useNativeNotificationIntent } from '@/features/account/components/use-native-notification-intent'
import { useChatAlertRouting } from '@/features/chat/use-chat-alert-routing'
import { useForegroundNotifications } from '@/features/account/components/use-foreground-notifications'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { announcementManagementRouteKind } from '@/features/announcements/announcement-management-path'
import type { ChatNoticeQuickOpen } from '@/features/account/api/notification-action-state'
import { Button } from '@/components/ui/button'
import { useFloatingChat } from '@/features/chat/floating-chat-preference'
import { ChatMiniPanel } from '@/features/chat/components/chat-mini-panel'
import { withCommunicationNavigation } from '@/components/shared/addon-navigation'
import { Megaphone } from 'lucide-react'
import { useAnnouncementManagementAccess } from '@/features/announcements/hooks/use-announcement-management-access'
import { usePortalPushMenuControl } from '@/features/account/components/use-portal-push-menu-control'
import { OwnAvatar } from '@/features/account/components/own-avatar'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  LayoutGrid,
  MessageSquare,
  UserRound,
  UsersRound,
  SlidersHorizontal,
  ShieldCheck,
  LogOut,
} from 'lucide-react'
import {
  PortalShell,
  type PortalNavItem,
  type PortalWorkspace,
} from '@/components/shared/portal-shell'
import {
  useAuthLanguage,
  useSessionIdentity,
  useAuthAction,
  useLogout,
} from '@/features/auth'
import { useAccountPreferences } from '@/features/account/api/account-queries'
import { updatePreferences } from '@/features/account/api/account-client'
import { useAccountInbox } from '@/features/account/components/use-account-inbox'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { BrandMark } from '@/features/settings/components/branding-media'
import { draftBrandUrl } from '@/features/settings/components/brand-assets'
import { useTheme } from '@/lib/theme-context'
import { revealAppearance } from '@/lib/appearance-transition'
import { notifyPortal } from '@/components/shared/notify-portal'
import { requestContextSwitch } from './context-switch-feedback'
import { PortalReleaseHealth } from '@/features/health'
import type { AccountPreferences } from '@/services/api/generated/accountPreferences'
import { eligibleWorkspace, type WorkspaceMembership } from './workspace-state'
import {
  useWorkspaceList,
  workspaceInitials,
  workspaceSubtitle,
} from './workspace-queries'

export function TeamContextShell({
  children,
  membership,
  teams,
  sectionItems,
  onSection,
  workspaceSection,
  workspaceListPending = false,
}: {
  children: ReactNode
  membership?: WorkspaceMembership
  teams: WorkspaceMembership[]
  sectionItems?: PortalNavItem[]
  onSection?: (id: string) => void
  workspaceSection?: 'dashboard' | 'team'
  workspaceListPending?: boolean
}) {
  const { t, setAccountLanguage } = useAuthLanguage()
  const { setAccountTheme } = useTheme()
  const session = useSessionIdentity()
  const accountId = session.user?.id ?? ''
  const client = useQueryClient()
  const navigate = useNavigate()
  const router = useRouter()
  const path = useRouterState({
    select: (state) =>
      state.matches.at(-1)?.pathname ?? state.location.pathname,
  })
  const {
    allowed: canManageAnnouncement,
    pending: announcementManagementPending,
  } = useAnnouncementManagementAccess(
    membership?.id,
    membership?.team_admin === true,
  )
  const navigationPending =
    workspaceListPending || announcementManagementPending
  const announcementActive =
    /\/announcements$/.test(path) || !!announcementManagementRouteKind(path)
  const descriptor = useApplicationDescriptor()
  const preferences = useAccountPreferences(accountId)
  const action = useAuthAction(),
    signout = useLogout()
  const [year] = useState(() => new Date().getFullYear())
  const [floatingChat] = useFloatingChat(accountId)
  const activeIdentity = useRef(accountId)
  useLayoutEffect(() => {
    activeIdentity.current = accountId
    return () => {
      activeIdentity.current = ''
    }
  }, [accountId])
  const notificationControls = usePortalPushMenuControl()
  const quickChatOpen = useRef<ChatNoticeQuickOpen | null>(null)
  const inbox = useAccountInbox(
    accountId,
    activeIdentity,
    preferences.data?.timezone,
    () => navigate({ to: '/account/security' }),
    { kind: 'team', teamId: membership?.id },
    quickChatOpen,
  )
  const chatUnread = useChatAlertRouting({
    team: membership?.id,
    identity: accountId + ':' + (session.user?.access_revision ?? ''),
    scopes:
      membership && session.chat_access?.teams.includes(membership.id)
        ? [membership.id]
        : [],
  })
  useForegroundNotifications(
    accountId ? authBoundaryIdentity(session) : '',
    {
      kind: 'team',
      teamId: membership?.id,
      chatScopes:
        membership && session.chat_access?.teams.includes(membership.id)
          ? [membership.id]
          : [],
    },
    quickChatOpen,
  )
  const notificationOpenRequest = useNativeNotificationIntent(
    accountId ? accountId + ':' + (session.user?.access_revision ?? '') : '',
    () => {
      if (membership && session.chat_access?.teams.includes(membership.id))
        void navigate({
          to: '/workspace/$teamId/chat',
          params: { teamId: membership.id },
          search: {},
        })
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
  const activeAccount = accountItems.find(
    (item) => item.id === path || path.startsWith(item.id + '/'),
  )
  function go(id: string) {
    if (id === 'news-manage' && canManageAnnouncement && membership) {
      void navigate({
        to: '/workspace/$teamId/announcements/manage',
        params: { teamId: membership.id },
      })
      return
    }
    if (id === 'workspace') {
      if (onSection) {
        onSection('overview')
        return
      }
      if (membership)
        void navigate({
          to: '/workspace/$teamId',
          params: { teamId: membership.id },
        })
      else void navigate({ to: '/workspace' })
      return
    }
    if (
      id === 'chat' &&
      membership &&
      session.chat_access?.teams.includes(membership.id)
    ) {
      void navigate({
        to: '/workspace/$teamId/chat',
        params: { teamId: membership.id },
      })
      return
    }
    if (id === 'details' && membership) {
      if (onSection) onSection('details')
      else
        void navigate({
          to: '/workspace/$teamId',
          params: { teamId: membership.id },
          search: { tab: 'details' },
        })
      return
    }
    switch (id) {
      case '/account/profile':
      case '/account/preferences':
      case '/account/security':
        void navigate({ to: id })
        return
      default:
        if (sectionItems?.some((item) => item.id === id)) onSection?.(id)
    }
  }
  function saveAppearance(
    appearance: AccountPreferences['appearance'],
    origin: HTMLElement,
  ) {
    if (session.state !== 'team_workspace' && session.state !== 'authenticated')
      return
    const current = client.getQueryData<AccountPreferences>([
      'account',
      accountId,
      'preferences',
    ])
    if (!current || preferences.isError) return
    void action.run(
      async () => {
        await client.cancelQueries({
          queryKey: ['account', accountId, 'preferences'],
        })
        const next = await updatePreferences({ ...current, appearance })
        const apply = () => {
          if (activeIdentity.current !== accountId) return
          setAccountTheme(next.appearance)
          setAccountLanguage(next.locale)
          client.setQueryData(['account', accountId, 'preferences'], next)
        }
        if (origin.isConnected) revealAppearance(origin, apply)
        else apply()
      },
      () =>
        notifyPortal({
          title: t('Could not save appearance', 'Tampilan gagal disimpan'),
          variant: 'error',
          operationId: 'workspace.appearance',
        }),
    )
  }
  const nav = {
    id: 'workspace',
    label: membership
      ? t('Dashboard', 'Dasbor')
      : t('Workspace', 'Ruang kerja'),
    icon: LayoutGrid,
  }
  const teamNavigation = {
    id: 'details',
    label: t('Team', 'Tim'),
    icon: UsersRound,
  }
  const workspaceNavigation = membership ? [nav, teamNavigation] : [nav]
  const communicationItems = [
    ...(canManageAnnouncement
      ? [
          {
            id: 'news-manage',
            label: t('Announcements', 'Pengumuman'),
            icon: Megaphone,
          },
        ]
      : []),
    ...(membership && session.chat_access?.teams.includes(membership.id)
      ? [{ id: 'chat', label: t('Chat', 'Chat'), icon: MessageSquare }]
      : []),
  ]
  const groups = withCommunicationNavigation(
    [{ label: t('Workspace', 'Ruang kerja'), items: workspaceNavigation }],
    communicationItems,
    'workspace',
    t,
  )
  const commandGroups = [
    ...withCommunicationNavigation(
      [
        {
          label: t('Workspace', 'Ruang kerja'),
          items: [...workspaceNavigation, ...(sectionItems ?? [])],
        },
      ],
      communicationItems,
      'workspace',
      t,
    ),
    { label: t('My account', 'Akun saya'), items: accountItems },
  ]
  const toOption = (team: WorkspaceMembership): PortalWorkspace => ({
    id: team.id,
    name: team.name,
    initials: workspaceInitials(team.name),
    iconKey: team.icon,
    subtitle: workspaceSubtitle(team, t),
  })
  const options: PortalWorkspace[] = [
    ...(session.state === 'authenticated'
      ? [
          {
            id: 'console',
            name: t('Admin Console', 'Konsol Admin'),
            initials: '',
            kind: 'console' as const,
          },
        ]
      : []),
    ...teams.map(toOption),
  ]
  // The account route itself needs no team authority. With several eligible
  // memberships and no exact context, the selector has no misleading current team.
  const selected = membership
    ? toOption(membership)
    : teams.length === 1
      ? toOption(teams[0])
      : {
          id: 'account',
          name: t('Choose workspace', 'Pilih ruang kerja'),
          initials: workspaceInitials(session.user?.name ?? ''),
          subtitle: t('My account', 'Akun saya'),
        }
  return (
    <PortalShell
      notificationOpenRequest={notificationOpenRequest}
      key={accountId}
      shortcutAccountId={accountId}
      brand={{
        title: descriptor.data?.name ?? 'Portal',
        tagline: t('Team workspace', 'Ruang kerja tim'),
        mark: (
          <BrandMark
            src={draftBrandUrl('logo', undefined, descriptor.data?.brand?.logo)}
          />
        ),
      }}
      topbarControls={
        !floatingChat &&
        membership &&
        session.chat_access?.teams.includes(membership.id) && (
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={t('Open Chat', 'Buka Chat')}
            onClick={() =>
              void navigate({
                to: '/workspace/$teamId/chat',
                params: { teamId: membership!.id },
              })
            }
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
          key={
            (session.user?.id ?? '') +
            ':' +
            session.user?.access_revision +
            ':' +
            (membership?.id ?? '')
          }
          visible={floatingChat && visible && !path.endsWith('/chat')}
          noticeOpenRef={quickChatOpen}
          application={false}
          teams={
            membership && session.chat_access?.teams.includes(membership.id)
              ? [membership]
              : []
          }
          openFull={(_team, conversation, kind) => {
            if (
              membership &&
              session.chat_access?.teams.includes(membership.id)
            )
              void navigate({
                to: '/workspace/$teamId/chat',
                params: { teamId: membership.id },
                search: { conversation, kind },
              })
          }}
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
        activeAccount?.id ??
        (path.endsWith('/chat') ? 'chat' : undefined) ??
        (announcementActive
          ? announcementManagementRouteKind(path)
            ? 'news-manage'
            : 'news-reader'
          : workspaceSection === 'team'
            ? 'details'
            : 'workspace')
      }
      breadcrumbRoot={
        activeAccount
          ? t('My account', 'Akun saya')
          : t('Team workspace', 'Ruang kerja tim')
      }
      breadcrumbLabel={
        path.endsWith('/chat')
          ? t('Chat', 'Chat')
          : announcementActive
            ? announcementManagementRouteKind(path)
              ? t('Announcements', 'Pengumuman')
              : t('Announcements', 'Pengumuman')
            : path === '/guide'
              ? t('Guide', 'Panduan')
              : (activeAccount?.label ??
                (workspaceSection === 'dashboard'
                  ? t('Dashboard', 'Dasbor')
                  : membership?.name) ??
                t('Workspace', 'Ruang kerja'))
      }
      translate={t}
      onNavigate={go}
      appearanceDisabled={
        !preferences.data || preferences.isError || action.busy
      }
      onAppearanceChange={saveAppearance}
      workspace={
        !navigationPending && options.length
          ? {
              selected,
              options,
              onChange: (id) => {
                if (id === 'console' && session.state === 'authenticated') {
                  void requestContextSwitch(
                    accountId,
                    'console',
                    '/dashboard',
                    () => navigate({ to: '/dashboard' }),
                    () => router.state.location.pathname,
                  )
                  return
                }
                if (eligibleWorkspace(teams, id))
                  void requestContextSwitch(
                    accountId,
                    id,
                    '/workspace/' + id,
                    () =>
                      navigate({
                        to: '/workspace/$teamId',
                        params: { teamId: id },
                        search: {},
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
        active: path === '/guide',
        onOpen: () =>
          void navigate({ to: '/guide', search: { topic: undefined } }),
      }}
      inbox={inbox}
      notificationControls={notificationControls}
      onNotificationSettings={() => go('/account/preferences')}
      account={{
        name: session.user?.name ?? t('Account', 'Akun'),
        initials: workspaceInitials(session.user?.name ?? ''),
        avatar: session.user?.avatar_revision ? (
          <OwnAvatar
            name={session.user.name}
            revision={session.user.avatar_revision}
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

export function TeamAccountShell({
  children,
  contextId,
}: {
  children: ReactNode
  contextId?: string
}) {
  const list = useWorkspaceList()
  const teams = !list.isError ? (list.data ?? []) : []
  return (
    <TeamContextShell
      teams={teams}
      workspaceListPending={list.isPending}
      membership={eligibleWorkspace(teams, contextId)}
    >
      {children}
    </TeamContextShell>
  )
}
