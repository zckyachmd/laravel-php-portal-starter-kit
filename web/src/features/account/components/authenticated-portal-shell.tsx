import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useRouterState, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  LayoutDashboard,
  UserRound,
  SlidersHorizontal,
  ShieldCheck,
  Settings,
  Cog,
  UserRoundPlus,
  LogOut,
} from 'lucide-react'
import {
  PortalShell,
  type PortalNavGroup,
} from '@/components/shared/portal-shell'
import {
  logout,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
} from '@/features/auth'
import { notifyPortal } from '@/components/shared/notify-portal'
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
  const signout = useAuthAction()
  const refresh = useSessionRefresh()
  // Keep the chrome aligned with the actual committed outlet during lazy navigation.
  const path = useRouterState({
    select: (state) =>
      state.matches.at(-1)?.pathname ?? state.location.pathname,
  })
  const navigate = useNavigate()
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
  const groups: PortalNavGroup[] = [
    {
      label: t('Workspace', 'Ruang kerja'),
      items: [
        {
          id: '/dashboard',
          label: t('Dashboard', 'Dasbor'),
          icon: LayoutDashboard,
        },
      ],
    },
  ]
  const canViewApplication = session.capabilities.includes(
    'settings.application.view',
  )
  const canViewAuthentication = session.capabilities.includes(
    'settings.authentication.view',
  )
  const canViewAccess = session.capabilities.includes('settings.access.view')
  if (canViewApplication || canViewAuthentication || canViewAccess) {
    groups.push({
      label: t('Administration', 'Administrasi'),
      items: [
        {
          id: '/settings',
          label: t('Settings', 'Pengaturan'),
          icon: Settings,
          children: [
            ...(canViewApplication
              ? [
                  {
                    id: '/settings/application',
                    label: t('Application', 'Aplikasi'),
                    icon: Cog,
                  },
                ]
              : []),
            ...(canViewAuthentication
              ? [
                  {
                    id: '/settings/authentication',
                    label: t('Authentication', 'Autentikasi'),
                    icon: ShieldCheck,
                  },
                ]
              : []),
            ...(canViewAccess
              ? [
                  {
                    id: '/settings/access-registration',
                    label: t('Access & registration', 'Akses & pendaftaran'),
                    icon: UserRoundPlus,
                  },
                ]
              : []),
          ],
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
      case '/dashboard':
      case '/settings/application':
      case '/settings/authentication':
      case '/settings/access-registration':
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
        notifyPortal({
          operationId: 'account.appearance',
          title: t('Appearance updated', 'Tampilan diperbarui'),
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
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
      active={path}
      breadcrumbRoot={t('Workspace', 'Ruang kerja')}
      breadcrumbLabel={
        path === '/settings/access-registration'
          ? t('Settings', 'Pengaturan') +
            ' / ' +
            t('Access & registration', 'Akses & pendaftaran')
          : path === '/settings/application'
            ? t('Settings', 'Pengaturan') + ' / ' + t('Application', 'Aplikasi')
            : path === '/settings/authentication'
              ? t('Settings', 'Pengaturan') +
                ' / ' +
                t('Authentication', 'Autentikasi')
              : activeAccount
                ? activeAccount.id === '/account/profile'
                  ? activeAccount.label
                  : t('My account', 'Akun saya') + ' / ' + activeAccount.label
                : undefined
      }
      onNavigate={go}
      translate={t}
      guide={{
        label: t('Guide', 'Panduan'),
        onOpen: () => go('/guide'),
        active: path === '/guide',
      }}
      appearanceDisabled={preferenceDisabled}
      onAppearanceChange={(appearance, origin) => save({ appearance }, origin)}
      inbox={inbox}
      account={{
        name: user?.name ?? t('Account', 'Akun'),
        initials,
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
            onSelect: () =>
              void signout.run(
                async () => {
                  await logout()
                  await refresh()
                },
                () =>
                  notifyPortal({
                    operationId: 'account.signout',
                    title: t('Could not sign out', 'Gagal keluar'),
                    variant: 'error',
                    dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
                  }),
              ),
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
