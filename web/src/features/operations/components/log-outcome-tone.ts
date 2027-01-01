import type { Outcome } from '../api/operations-client'

export function outcomeTone(outcome: Outcome) {
  switch (outcome) {
    case 'succeeded':
      return {
        dot: 'bg-success',
        text: 'text-success',
        badge: 'border-success/30 bg-success-surface text-success',
      }
    case 'failed':
      return {
        dot: 'bg-destructive',
        text: 'text-destructive',
        badge: 'border-destructive/30 bg-destructive/10 text-destructive',
      }
    case 'queued':
      return {
        dot: 'bg-warning',
        text: 'text-warning',
        badge: 'border-warning/30 bg-warning-surface text-warning',
      }
    case 'cancelled':
      return {
        dot: 'bg-muted-foreground',
        text: 'text-foreground',
        badge: 'border-border bg-muted/50 text-muted-foreground',
      }
  }
}
