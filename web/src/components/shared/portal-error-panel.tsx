import { useId, type ReactNode } from 'react'
import {
  LockKeyhole,
  ZoomOut,
  TriangleAlert,
  WifiOff,
  Clock3,
  Wrench,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export function PortalErrorPanel({
  code,
  codeLabel = 'Error',
  checking = false,
  title,
  description,
  actions,
  standalone = false,
}: {
  code:
    | 401
    | 403
    | 404
    | 419
    | 422
    | 429
    | 500
    | 503
    | 'offline'
    | 'access'
    | 'unexpected'
  checking?: boolean
  codeLabel?: string | null
  title: string
  description: string
  actions: ReactNode
  standalone?: boolean
}) {
  const id = useId()
  const Icon =
    code === 'offline'
      ? WifiOff
      : code === 429 || code === 419
        ? Clock3
        : code === 503
          ? Wrench
          : code === 'access' || code === 401
            ? ShieldAlert
            : code === 403
              ? LockKeyhole
              : code === 404
                ? ZoomOut
                : TriangleAlert
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'portal-error-panel',
        standalone && 'portal-error-standalone',
        (code === 500 || code === 'unexpected') && 'portal-error-warning',
        checking && 'portal-error-checking',
      )}
    >
      <div className="portal-error-illustration" aria-hidden="true">
        <span className="portal-error-emblem">
          {checking ? (
            <RefreshCw strokeWidth={1.5} />
          ) : (
            <Icon strokeWidth={1.5} />
          )}
        </span>
        <span className="portal-error-orbit" />
        <i />
        <i />
      </div>
      <div className="portal-error-copy">
        {codeLabel !== null && (
          <span className="portal-error-code">
            {codeLabel}
            {typeof code === 'number' ? ` ${code}` : ''}
          </span>
        )}
        <h1 id={id}>{title}</h1>
        <p>{description}</p>
        <div className="portal-error-actions">{actions}</div>
      </div>
    </section>
  )
}
