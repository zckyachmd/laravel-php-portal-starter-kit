import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  BookOpen,
  LayoutDashboard,
  UserRound,
  SlidersHorizontal,
  ShieldCheck,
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
import { HealthStatus } from '@/features/health'
import { useTheme } from '@/lib/theme-context'
import { revealAppearance } from '@/lib/appearance-transition'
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
  const query = useAccountPreferences(id)
  const client = useQueryClient()
  const { setLanguage, t } = useAuthLanguage()
  const { setTheme } = useTheme()
  const action = useAuthAction()
  const signout = useAuthAction()
  const refresh = useSessionRefresh()
  const path = useLocation().pathname
  const navigate = useNavigate()
  const user = session.user
  const initials =
    user?.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join('') || 'P'
  const accountItems = [
    { id: '/account/profile', label: t('Profile', 'Profil'), icon: UserRound },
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
    {
      label: t('Account', 'Akun'),
      items: [
        {
          id: '/account/profile',
          label: t('My account', 'Akun saya'),
          icon: UserRound,
        },
      ],
    },
  ]
  const commandGroups = [
    groups[0]!,
    { label: t('My account', 'Akun saya'), items: accountItems },
    {
      label: t('Help', 'Bantuan'),
      items: [{ id: '/guide', label: t('Guide', 'Panduan'), icon: BookOpen }],
    },
  ]
  function go(to: string) {
    switch (to) {
      case '/dashboard':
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
          setLanguage(next.locale)
          setTheme(next.appearance)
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
  const accountPage = path.startsWith('/account/')
  const activeAccount = accountItems.find(
    (item) => item.id === path || path.startsWith(item.id + '/'),
  )
  return (
    <PortalShell
      brand={{
        title: 'Portal',
        tagline: t('Admin workspace', 'Ruang kerja admin'),
      }}
      groups={groups}
      commandGroups={commandGroups}
      active={accountPage ? '/account/profile' : path}
      breadcrumbRoot={t('Admin console', 'Konsol admin')}
      breadcrumbLabel={
        activeAccount
          ? t('My account', 'Akun saya') + ' / ' + activeAccount.label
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
      account={{
        name: user?.name ?? t('Account', 'Akun'),
        initials,
        actions: [
          ...accountItems.map((item) => ({
            label: item.label,
            onSelect: () => go(item.id),
          })),
          {
            label: t('Sign out', 'Keluar'),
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
          <span>{'© ' + year + ' Portal'}</span>
          <Link
            to="/health"
            className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HealthStatus translate={t} />
          </Link>
        </>
      }
    >
      {children}
    </PortalShell>
  )
}
