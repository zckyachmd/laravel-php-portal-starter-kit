import { LoaderCircle, ShieldCheck } from 'lucide-react'
import type { PortalNotice } from './portal-shell'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'

export function PortalNotificationItem({
  notice,
  disabled,
  pending,
  unreadLabel,
  pendingLabel,
  onOpen,
}: {
  notice: PortalNotice
  disabled: boolean
  pending: boolean
  unreadLabel: string
  pendingLabel: string
  onOpen: () => void
}) {
  const Icon = notice.icon ?? ShieldCheck
  return (
    <button
      type="button"
      className={cn(
        'portal-inbox-row portal-inbox-entry',
        notice.unread && 'portal-inbox-unread',
      )}
      aria-disabled={disabled}
      data-action-unavailable={notice.actionDisabled || undefined}
      data-severity={notice.severity}
      aria-busy={pending || undefined}
      onClick={onOpen}
    >
      <span className="portal-inbox-event-icon" aria-hidden="true">
        <Icon />
      </span>
      <span className="portal-inbox-message">
        <strong className="portal-inbox-title">{notice.title}</strong>
        <span className="portal-inbox-description">{notice.description}</span>
        <span className="portal-inbox-meta">
          <time
            dateTime={notice.dateTime}
            title={notice.timeLabel}
            aria-label={notice.timeLabel ?? notice.time}
          >
            {notice.time}
          </time>
          {notice.contextLabel && <span>{notice.contextLabel}</span>}
          {notice.statusLabel && (
            <span className="portal-inbox-status">{notice.statusLabel}</span>
          )}
          {pending && <span className="sr-only">{pendingLabel}</span>}
        </span>
        {notice.actionLabel && (
          <span className="sr-only">{notice.actionLabel}</span>
        )}
        {notice.unread && <span className="sr-only">{unreadLabel}</span>}
      </span>
      <span className="portal-inbox-indicator" aria-hidden="true">
        {pending ? (
          <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" />
        ) : (
          <span
            className={cn('portal-notice-dot', !notice.unread && 'invisible')}
          />
        )}
      </span>
    </button>
  )
}

export function PortalNotificationSkeleton() {
  return (
    <div className="portal-inbox-row" aria-hidden="true">
      <Skeleton className="portal-inbox-event-icon portal-inbox-icon-skeleton" />
      <span className="portal-inbox-message">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-16" />
      </span>
      <span className="portal-inbox-indicator">
        <Skeleton className="size-2 rounded-full" />
      </span>
    </div>
  )
}
