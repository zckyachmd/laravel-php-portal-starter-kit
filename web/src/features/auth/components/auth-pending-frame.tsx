import { useState } from 'react'
import { AuthScreenLoading } from '@/components/shared/auth-screen-loading'
import { AuthContentSurface } from './auth-content-surface'
import { authFrameClass, authRouteGeometry } from './auth-layout-geometry'
import { BrandStackArtwork } from '@/features/settings/components/brand-stack-artwork'
import { Layers } from 'lucide-react'

/** Route code/session is not ready. Render public branding and an honest status only. */
export function AuthPendingContent({
  pathname,
  label,
}: {
  pathname: string
  label: string
}) {
  const geometry = authRouteGeometry(pathname)
  const [year] = useState(() => new Date().getFullYear())
  return (
    <AuthContentSurface
      split={geometry.split}
      wide={geometry.wide}
      artwork={
        <>
          <div className="auth-review-artwork-image">
            <BrandStackArtwork className="mx-auto w-full max-w-[310px] shrink-0" />
          </div>
          <div className="auth-review-panel-name relative flex items-center gap-2 font-semibold">
            <Layers aria-hidden="true" className="size-6" />
            Portal
          </div>
          <div className="auth-review-panel-copy relative space-y-2">
            <p className="max-w-[300px] text-3xl leading-tight font-semibold tracking-tight">
              Your workspace, connected.
            </p>
          </div>
          <div className="auth-review-panel-footer relative border-t py-4 text-xs">
            © {year} Portal.
          </div>
        </>
      }
    >
      <AuthScreenLoading label={label} />
    </AuthContentSurface>
  )
}

export function AuthPendingFrame({
  pathname,
  label,
}: {
  pathname: string
  label: string
}) {
  const geometry = authRouteGeometry(pathname)
  const [year] = useState(() => new Date().getFullYear())
  return (
    <div
      className={authFrameClass(geometry.split, geometry.intent, geometry.gate)}
    >
      <div className="auth-review-header flex items-center gap-3 px-3 py-2 sm:px-8 min-h-[64px] shrink-0 border-b bg-card">
        <span className="portal-brand-mark !size-9 !rounded-lg overflow-hidden">
          <Layers aria-hidden="true" className="size-5" />
        </span>
        <strong className="text-base font-semibold">Portal</strong>
      </div>
      <AuthPendingContent pathname={pathname} label={label} />
      <div className="auth-review-footer flex min-h-12 shrink-0 items-center justify-between gap-3 border-t bg-card px-3 py-2 text-xs text-muted-foreground sm:px-8">
        © {year} Portal.
      </div>
    </div>
  )
}
