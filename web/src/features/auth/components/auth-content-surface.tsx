import type { ReactNode } from 'react'
import { Card } from '@/components/ui/card'
import type { AuthCardWidth } from './auth-layout-geometry'
import './auth-layout.css'

/** Shared structural surface: identical geometry for loading and settled auth. */
export function AuthContentSurface({
  children,
  split = false,
  wide = false,
  artwork,
  customArtwork = false,
}: {
  children: ReactNode
  split?: boolean
  wide?: AuthCardWidth
  artwork?: ReactNode
  customArtwork?: boolean
}) {
  return split ? (
    <main className="auth-review-main min-w-0 flex-1">
      <div className="auth-review-split-card">
        <section className="auth-review-form min-w-0 flex flex-col justify-center gap-5">
          {children}
        </section>
        <aside
          data-custom-artwork={customArtwork ? '' : undefined}
          className="auth-review-artwork portal-auth-brand portal-highlight relative hidden min-w-0 flex-col justify-between overflow-hidden lg:flex"
        >
          {artwork}
        </aside>
      </div>
    </main>
  ) : (
    <main className="auth-review-main min-w-0 flex-1">
      <Card
        className={
          'auth-review-card w-full overflow-hidden border p-0 ' +
          (wide === 'recovery'
            ? 'max-w-[760px]'
            : wide === 'compact'
              ? 'max-w-[420px]'
              : wide
                ? 'max-w-[640px]'
                : 'max-w-[500px]')
        }
      >
        <section className="auth-review-card-body mx-auto w-full min-w-0 space-y-5">
          {children}
        </section>
      </Card>
    </main>
  )
}
