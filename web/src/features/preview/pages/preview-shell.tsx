import { useEffect, useState } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { Blocks, FlaskConical, House, LayoutTemplate } from 'lucide-react'
import {
  PortalShell,
  type PortalNavGroup,
} from '@/components/shared/portal-shell'
import { PortalReleaseHealth } from '@/features/health'
import { PreviewStateContext } from './preview-state'

const destinations = {
  overview: '/preview',
  components: '/preview/components',
  pages: '/preview/pages',
  shell: '/preview/components',
  guide: '/preview/guide',
  application: '/',
} as const
const navigation: readonly PortalNavGroup[] = [
  {
    label: 'Development preview',
    items: [
      { id: 'overview', label: 'Preview overview', icon: FlaskConical },
      { id: 'components', label: 'Components', icon: Blocks },
      { id: 'pages', label: 'Page previews', icon: LayoutTemplate },
    ],
  },
  {
    label: 'Application',
    items: [{ id: 'application', label: 'Back to application', icon: House }],
  },
]
const teams = [
  { id: 'engineering', name: 'Engineering', initials: 'EN' },
  { id: 'support', name: 'Customer Support', initials: 'CS' },
]

export function PreviewShell() {
  const navigate = useNavigate()
  const pathname = useRouterState({
    select: (state) => state.location.pathname.replace(/\/$/, '') || '/',
  })
  const active =
    Object.entries(destinations).find(([, path]) => path === pathname)?.[0] ??
    'overview'
  const [teamsEnabled, setTeamsEnabled] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [teamId, setTeamId] = useState('engineering')
  const [unread, setUnread] = useState(true)
  useEffect(() => {
    document.documentElement.dataset.portalMotion = reducedMotion
      ? 'reduce'
      : 'system'
    return () => {
      delete document.documentElement.dataset.portalMotion
    }
  }, [reducedMotion])
  function open(id: string) {
    if (!Object.hasOwn(destinations, id)) return
    if (id === 'shell') {
      void navigate({ to: '/preview/components', search: { section: 'shell' } })
      return
    }
    const to = destinations[id as keyof typeof destinations]
    void navigate({ to })
  }
  const selected = teams.find((team) => team.id === teamId) ?? teams[0]
  const workspace = teamsEnabled
    ? { selected, options: teams, onChange: setTeamId }
    : undefined
  return (
    <PortalShell
      brand={{ title: 'Portal preview', tagline: 'Development only' }}
      groups={navigation}
      active={active}
      breadcrumbRoot="Preview"
      sidebarCollapsed={sidebarCollapsed}
      onSidebarCollapsedChange={setSidebarCollapsed}
      onNavigate={open}
      workspace={workspace}
      guide={{
        label: 'Preview guide',
        active: active === 'guide',
        onOpen: () => open('guide'),
      }}
      notices={[
        {
          id: 'preview',
          title: 'Foundation preview available',
          description: 'Open the component examples.',
          time: 'Preview',
          unread,
          onOpen: () => {
            setUnread(false)
            open('components')
          },
        },
      ]}
      account={{
        name: 'Preview account',
        initials: 'PA',
        actions: [
          { label: 'Preview preferences', onSelect: () => open('preferences') },
          { label: 'Preview guide', onSelect: () => open('guide') },
        ],
      }}
      footer={
        <>
          <span>© Portal · Development preview</span>
          <PortalReleaseHealth />
        </>
      }
    >
      <PreviewStateContext.Provider
        value={{
          shell: {
            teamsEnabled,
            onTeamsChange: setTeamsEnabled,
            collapsed: sidebarCollapsed,
            onCollapsedChange: setSidebarCollapsed,
            unread,
            onResetNotice: () => setUnread(true),
          },
          reducedMotion,
          setReducedMotion,
        }}
      >
        <Outlet />
      </PreviewStateContext.Provider>
    </PortalShell>
  )
}
