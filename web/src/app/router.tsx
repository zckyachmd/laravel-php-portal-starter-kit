import {
  validateChatSearch,
  validateWorkspaceChatSearch,
} from '@/features/chat/chat-scope-state'
import {
  validateAnnouncementSearch,
  validateAnnouncementManagementSearch,
  validateAnnouncementEditorSearch,
} from '@/features/announcements/announcement-route-state'
import { operationsSettingsFilters } from '@/features/settings/operations-route-state'
import { validateTeamTabSearch } from '@/features/teams/team-tab-state'
import { validateMailSearch } from '@/features/mail-delivery/mail-delivery-client'
import { validateAnalyticsSearch } from '@/features/operations/analytics-route-state'
import {
  validateModuleDirectorySearch,
  validateTeamDirectorySearch,
} from '@/features/access-management/directory-filter-state'
import { RouteUnexpectedError } from './route-unexpected-error'
import { ColdRoutePending } from './cold-route-pending'
import { queryClient } from './query-client'
import { WorkspaceRoutePending } from '@/features/team-workspace/workspace-route-pending'
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import {
  validatePreviewSection,
  validatePreviewFamily,
  validatePreviewPageState,
} from '@/features/preview/pages/preview-route-state'

import {
  validateUsersSearch,
  validateRolesSearch,
} from '@/features/access-management/route-state'
import { validateAuthenticationSettingsSearch } from '@/features/settings/authentication-route-state'
import { validateLogsSearch } from '@/features/operations/logs-route-state'
import {
  initializeInvitationLinkCapture,
  validateInvitationContinuation,
} from '@/features/invitations/api/invitation-link'
import {
  validateHelpSearch,
  validatePublicHelpSearch,
  validateResetSearch,
} from '@/features/auth/api/session-state'

initializeInvitationLinkCapture(import.meta.env.BASE_URL)

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: lazyRouteComponent(
    () => import('./not-found-page'),
    'NotFoundPage',
  ),
})
const applicationRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'application',
  component: lazyRouteComponent(
    () => import('@/features/health/components/health-layout'),
    'HealthLayout',
  ),
})
const healthRoute = createRoute({
  getParentRoute: () => applicationRoute,
  path: '/health',
  component: lazyRouteComponent(
    () => import('@/features/health/components/health-page'),
    'HealthPage',
  ),
})
const applicationTree = applicationRoute.addChildren([healthRoute])
const authFlowRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'auth-flow',
  component: lazyRouteComponent(
    () => import('@/features/auth/components/auth-session-boundary'),
    'AuthSessionBoundary',
  ),
})
const authIndexRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/',
  component: () => null,
})
const loginRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/login',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/auth-pages'),
    'LoginPage',
  ),
})
const invitationRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/invitation',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/invitations/pages/invitation-page'),
    'InvitationPage',
  ),
})
const registerRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/register',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/recovery-pages'),
    'RegisterPage',
  ),
})
const forgotPasswordRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/forgot-password',
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/recovery-pages'),
    'ForgotPasswordPage',
  ),
})
const resetPasswordRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/reset-password',
  validateSearch: validateResetSearch,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/recovery-pages'),
    'ResetPasswordPage',
  ),
})
const challengeRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/two-factor-challenge',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/auth-pages'),
    'ChallengePage',
  ),
})
const verificationRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/verify-email',
  validateSearch: (search: Record<string, unknown>) => ({
    ...validateInvitationContinuation(search),
    verified: search.verified === 1 || search.verified === '1' ? 1 : undefined,
    error:
      search.error === 'invalid-link' ? ('invalid-link' as const) : undefined,
  }),
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/auth-pages'),
    'VerificationPage',
  ),
})
const passkeyChallengeRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/passkey-challenge',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/passkey-challenge-page'),
    'PasskeyChallengePage',
  ),
})
const requiredPasswordRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/required-password',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/required-password-page'),
    'RequiredPasswordPage',
  ),
})
const enrollmentRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/mfa-enrollment',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/mfa-page'),
    'MfaEnrollmentPage',
  ),
})
const recoveryRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/mfa-recovery',
  validateSearch: validateInvitationContinuation,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/mfa-page'),
    'RecoveryCodesPage',
  ),
})
const accessRequiredRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/access-required',
  component: lazyRouteComponent(
    () => import('@/features/access/pages/access-required-page'),
    'AccessRequiredPage',
  ),
})
const accessRequestRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/access-request',
  component: lazyRouteComponent(
    () => import('@/features/access/pages/access-request-page'),
    'AccessRequestPage',
  ),
})
const announcementRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/announcements',
  validateSearch: validateAnnouncementSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-feed-page'),
    'AnnouncementFeedPage',
  ),
})
const workspaceAnnouncementRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/workspace/$teamId/announcements',
  validateSearch: validateAnnouncementSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-feed-page'),
    'WorkspaceAnnouncementFeedPage',
  ),
})
const announcementManagementRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/announcements/manage',
  validateSearch: validateAnnouncementManagementSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-management-page'),
    'AnnouncementManagementPage',
  ),
})
const workspaceAnnouncementManagementRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/workspace/$teamId/announcements/manage',
  validateSearch: validateAnnouncementManagementSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-management-page'),
    'WorkspaceAnnouncementManagementPage',
  ),
})
const announcementCreateRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/announcements/manage/create',
  validateSearch: validateAnnouncementManagementSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-management-page'),
    'AnnouncementCreatePage',
  ),
})
const announcementEditRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/announcements/manage/$announcementId/edit',
  validateSearch: validateAnnouncementEditorSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-management-page'),
    'AnnouncementEditPage',
  ),
})
const workspaceAnnouncementCreateRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/workspace/$teamId/announcements/manage/create',
  validateSearch: validateAnnouncementManagementSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-management-page'),
    'WorkspaceAnnouncementCreatePage',
  ),
})
const workspaceAnnouncementEditRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/workspace/$teamId/announcements/manage/$announcementId/edit',
  validateSearch: validateAnnouncementEditorSearch,
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-management-page'),
    'WorkspaceAnnouncementEditPage',
  ),
})
const workspaceIndexRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/workspace',
  component: lazyRouteComponent(
    () => import('@/features/team-workspace/workspace-pages'),
    'WorkspaceIndexPage',
  ),
})
const workspaceDetailRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/workspace/$teamId',
  validateSearch: validateTeamTabSearch,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ params, abortController }) => {
      const { prepareWorkspaceRoute } =
        await import('@/features/team-workspace/route-read-preparation')
      return prepareWorkspaceRoute(
        queryClient,
        params.teamId,
        abortController.signal,
      )
    },
  },
  pendingMinMs: 0,
  pendingComponent: WorkspaceRoutePending,
  component: lazyRouteComponent(
    () => import('@/features/team-workspace/workspace-pages'),
    'WorkspaceDetailPage',
  ),
})
const chatRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/chat',
  validateSearch: validateChatSearch,
  component: lazyRouteComponent(
    () => import('@/features/chat/pages/chat-page'),
    'ChatPage',
  ),
})
const workspaceChatRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/workspace/$teamId/chat',
  validateSearch: validateWorkspaceChatSearch,
  component: lazyRouteComponent(
    () => import('@/features/chat/pages/chat-page'),
    'WorkspaceChatPage',
  ),
})
const chatSettingsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/settings/modules/chat',
  component: lazyRouteComponent(
    () => import('@/features/chat/pages/chat-settings-page'),
    'ChatSettingsPage',
  ),
})
const modulesRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/modules',
  validateSearch: validateModuleDirectorySearch,
  component: lazyRouteComponent(
    () => import('@/features/modules/pages/modules-page'),
    'ModulesPage',
  ),
})

const logsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/logs',
  validateSearch: validateLogsSearch,
  component: lazyRouteComponent(
    () => import('@/features/operations/pages/logs-page'),
    'LogsPage',
  ),
})
const analyticsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/analytics',
  validateSearch: validateAnalyticsSearch,
  component: lazyRouteComponent(
    () => import('@/features/operations/pages/analytics-page'),
    'AnalyticsPage',
  ),
})
const emailDeliveryRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/email-delivery',
  validateSearch: validateMailSearch,
  component: lazyRouteComponent(
    () => import('@/features/mail-delivery/mail-delivery-page'),
    'MailDeliveryPage',
  ),
})
const rolesRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/roles',
  validateSearch: validateRolesSearch,
  component: lazyRouteComponent(
    () => import('@/features/roles/pages/roles-page'),
    'RolesPage',
  ),
})
const teamsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/teams',
  validateSearch: validateTeamDirectorySearch,
  component: lazyRouteComponent(
    () => import('@/features/teams/pages/teams-route'),
    'TeamsRoutePage',
  ),
})
const teamDetailRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/teams/$teamId',
  validateSearch: validateTeamTabSearch,
  component: lazyRouteComponent(
    () => import('@/features/teams/pages/team-detail-route'),
    'TeamDetailRoutePage',
  ),
})
const usersRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/users',
  validateSearch: validateUsersSearch,
  component: lazyRouteComponent(
    () => import('@/features/users/pages/users-route'),
    'UsersRoutePage',
  ),
})

const applicationSettingsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/settings/application',
  component: lazyRouteComponent(
    () => import('@/features/settings/pages/application-settings-page'),
    'ApplicationSettingsPage',
  ),
})

const accessRegistrationSettingsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/settings/access-registration',
  beforeLoad: () => {
    throw redirect({
      to: '/settings/authentication',
      search: { tab: 'registration' },
      replace: true,
    })
  },
})

const authenticationSettingsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/settings/authentication',
  validateSearch: validateAuthenticationSettingsSearch,
  component: lazyRouteComponent(
    () =>
      import('@/features/settings/pages/unified-authentication-settings-page'),
    'UnifiedAuthenticationSettingsPage',
  ),
})

const operationsSettingsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/settings/operations',
  validateSearch: operationsSettingsFilters.validate,
  component: lazyRouteComponent(
    () => import('@/features/settings/pages/operations-settings-page'),
    'OperationsSettingsPage',
  ),
})
const announcementSettingsRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/settings/modules/announcements',
  component: lazyRouteComponent(
    () => import('@/features/announcements/pages/announcement-settings-page'),
    'AnnouncementSettingsPage',
  ),
})
const dashboardRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/dashboard',
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ abortController }) => {
      const { prepareConsoleRoute } =
        await import('@/features/team-workspace/route-read-preparation')
      return prepareConsoleRoute(queryClient, abortController.signal)
    },
  },
  pendingMinMs: 0,
  component: lazyRouteComponent(
    () => import('@/features/dashboard/pages/dashboard-page'),
    'DashboardPage',
  ),
})

const accountProfileRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/account/profile',
  validateSearch: (
    search: Record<string, unknown>,
  ): { 'email-change'?: 'verified' | 'invalid' } => ({
    'email-change':
      search['email-change'] === 'verified' ||
      search['email-change'] === 'invalid'
        ? search['email-change']
        : undefined,
  }),
  component: lazyRouteComponent(
    () => import('@/features/account/pages/profile-page'),
    'ProfilePage',
  ),
})
const accountProfileEditRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/account/profile/edit',
  component: lazyRouteComponent(
    () => import('@/features/account/pages/profile-page'),
    'ProfileEditPage',
  ),
})
const accountPreferencesRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/account/preferences',
  component: lazyRouteComponent(
    () => import('@/features/account/pages/preferences-page'),
    'PreferencesPage',
  ),
})
const accountSecurityRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/account/security',
  component: lazyRouteComponent(
    () => import('@/features/account/pages/security-page'),
    'SecurityPage',
  ),
})
const accountTotpRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/account/security/totp',
  component: lazyRouteComponent(
    () => import('@/features/account/pages/security-setup-pages'),
    'AuthenticatorSetupPage',
  ),
})
const accountPasskeyAddRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/account/security/passkeys/add',
  component: lazyRouteComponent(
    () => import('@/features/account/pages/security-setup-pages'),
    'AddPasskeyPage',
  ),
})
const helpRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/help',
  validateSearch: validatePublicHelpSearch,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/help-page'),
    'HelpPage',
  ),
})
const guideRoute = createRoute({
  getParentRoute: () => authFlowRoute,
  path: '/guide',
  validateSearch: validateHelpSearch,
  component: lazyRouteComponent(
    () => import('@/features/auth/pages/guide-page'),
    'GuidePage',
  ),
})

const authTree = authFlowRoute.addChildren([
  authIndexRoute,
  loginRoute,
  invitationRoute,
  registerRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
  challengeRoute,
  verificationRoute,
  requiredPasswordRoute,
  enrollmentRoute,
  passkeyChallengeRoute,
  recoveryRoute,
  accessRequiredRoute,
  accessRequestRoute,
  workspaceIndexRoute,
  announcementRoute,
  workspaceAnnouncementRoute,
  announcementManagementRoute,
  workspaceAnnouncementManagementRoute,
  announcementCreateRoute,
  announcementEditRoute,
  workspaceAnnouncementCreateRoute,
  workspaceAnnouncementEditRoute,
  workspaceDetailRoute,
  workspaceChatRoute,
  chatRoute,
  chatSettingsRoute,
  dashboardRoute,
  announcementSettingsRoute,
  modulesRoute,
  logsRoute,
  analyticsRoute,
  emailDeliveryRoute,
  rolesRoute,
  teamsRoute,
  teamDetailRoute,
  usersRoute,
  applicationSettingsRoute,
  operationsSettingsRoute,
  authenticationSettingsRoute,
  accessRegistrationSettingsRoute,
  accountProfileRoute,
  accountProfileEditRoute,
  accountPreferencesRoute,
  accountSecurityRoute,
  accountTotpRoute,
  accountPasskeyAddRoute,
  helpRoute,
  guideRoute,
])

function createDevelopmentRoutes() {
  const previewRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/preview',
    component: Outlet,
  })
  const shellRoute = createRoute({
    getParentRoute: () => previewRoute,
    id: 'previewShell',
    component: lazyRouteComponent(
      () => import('@/features/preview/pages/preview-shell'),
      'PreviewShell',
    ),
  })
  const overviewRoute = createRoute({
    getParentRoute: () => shellRoute,
    path: '/',
    component: lazyRouteComponent(
      () => import('@/features/preview/pages/preview-page'),
      'PreviewOverview',
    ),
  })
  const componentsRoute = createRoute({
    getParentRoute: () => shellRoute,
    path: '/components',
    validateSearch: validatePreviewSection,
    component: lazyRouteComponent(
      () => import('@/features/preview/pages/preview-page'),
      'PreviewComponents',
    ),
  })
  const pagesRoute = createRoute({
    getParentRoute: () => shellRoute,
    path: '/pages',
    validateSearch: validatePreviewPageState,
    component: lazyRouteComponent(
      () => import('@/features/preview/pages/page-states-specimen'),
      'PageStatesSpecimen',
    ),
  })
  const legacyPreferences = createRoute({
    getParentRoute: () => previewRoute,
    path: '/preferences',
    beforeLoad: () => {
      throw redirect({
        to: '/preview/components',
        search: { section: 'shell' },
        replace: true,
      })
    },
  })
  const announcementRoute = createRoute({
    getParentRoute: () => shellRoute,
    path: '/news',
    component: lazyRouteComponent(
      () => import('@/features/preview/pages/announcement-specimen'),
      'AnnouncementSpecimen',
    ),
  })
  const guideRoute = createRoute({
    getParentRoute: () => shellRoute,
    path: '/guide',
    component: lazyRouteComponent(
      () => import('@/features/preview/pages/preview-page'),
      'PreviewGuide',
    ),
  })
  const registryRoute = createRoute({
    getParentRoute: () => previewRoute,
    path: '/components/registry',
    validateSearch: validatePreviewFamily,
    component: lazyRouteComponent(
      () => import('@/features/preview/pages/registry-specimen'),
      'RegistrySpecimen',
    ),
  })
  const legacyPreviewRegistry = createRoute({
    getParentRoute: () => previewRoute,
    path: '/registry',
    validateSearch: validatePreviewFamily,
    beforeLoad: ({ search }) => {
      throw redirect({
        to: '/preview/components/registry',
        search,
        replace: true,
      })
    },
  })
  const legacyRegistryRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/foundation/registry',
    beforeLoad: () => {
      throw redirect({
        to: '/preview/components/registry',
        search: { family: 'forms' },
        replace: true,
      })
    },
  })
  return [
    previewRoute.addChildren([
      shellRoute.addChildren([
        overviewRoute,
        componentsRoute,
        pagesRoute,
        announcementRoute,
        guideRoute,
      ]),
      registryRoute,
      legacyPreferences,
      legacyPreviewRegistry,
    ]),
    legacyRegistryRoute,
  ] as const
}
const developmentRoutes: Array<
  ReturnType<typeof createDevelopmentRoutes>[number]
> = import.meta.env.DEV ? [...createDevelopmentRoutes()] : []
const routeTree = rootRoute.addChildren([
  applicationTree,
  authTree,
  ...developmentRoutes,
])
export const router = createRouter({
  routeTree,
  defaultErrorComponent: RouteUnexpectedError,
  defaultPendingComponent: ColdRoutePending,
  defaultPendingMinMs: 0,
  basepath: import.meta.env.BASE_URL,
  scrollRestoration: true,
  scrollToTopSelectors: ['[data-scroll-restoration-id="portal-content"]'],
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
