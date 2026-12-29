import { useId, type ReactNode } from 'react'
import { LockKeyhole, ZoomOut, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

export function PortalErrorPanel({
  code,
  codeLabel = 'Error',
  title,
  description,
  actions,
  standalone = false,
}: {
  code: 403 | 404 | 500
  codeLabel?: string
  title: string
  description: string
  actions: ReactNode
  standalone?: boolean
}) {
  const id = useId()
  const Icon =
    code === 403 ? LockKeyhole : code === 404 ? ZoomOut : TriangleAlert
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'portal-error-panel',
        standalone && 'portal-error-standalone',
        code === 500 && 'portal-error-warning',
      )}
    >
      <div className="portal-error-illustration" aria-hidden="true">
        <Icon strokeWidth={1.5} />
        <i />
        <i />
      </div>
      <div className="portal-error-copy">
        <span className="portal-error-code">
          {codeLabel} {code}
        </span>
        <h1 id={id}>{title}</h1>
        <p>{description}</p>
        <div className="portal-error-actions">{actions}</div>
      </div>
    </section>
  )
}
