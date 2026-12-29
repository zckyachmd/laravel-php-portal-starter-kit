import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { ThemeProvider } from './theme-provider'
import { RouteProgress } from './route-progress'
import { RouteEntryMotion } from './route-entry-motion'
import { PageTitle } from './page-title'
import { Toaster } from '@/components/ui/sonner'
import { router } from './router'
import { BrandFavicon } from '@/features/settings/components/brand-favicon'

const queryClient = new QueryClient()

export function AppProviders() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <BrandFavicon />
        <RouteProgress />
        <RouteEntryMotion />
        <PageTitle />
        <RouterProvider router={router} />
        <Toaster
          position="bottom-right"
          visibleToasts={3}
          duration={6000}
          closeButton
          offset={16}
          mobileOffset={16}
        />
      </QueryClientProvider>
    </ThemeProvider>
  )
}
