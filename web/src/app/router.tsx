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

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: lazyRouteComponent(
    () => import('@/features/starter/pages/starter-page'),
    'NotFoundPage',
  ),
})
const applicationRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'application',
  component: lazyRouteComponent(
    () => import('@/features/starter/pages/starter-page'),
    'ApplicationShell',
  ),
})
const indexRoute = createRoute({
  getParentRoute: () => applicationRoute,
  path: '/',
  component: lazyRouteComponent(
    () => import('@/features/starter/pages/starter-page'),
    'StarterPage',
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
const applicationTree = applicationRoute.addChildren([indexRoute, healthRoute])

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
const routeTree = rootRoute.addChildren([applicationTree, ...developmentRoutes])
export const router = createRouter({ routeTree, scrollRestoration: true })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
