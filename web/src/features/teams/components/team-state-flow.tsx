import { useId, useState } from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { useAuthLanguage } from '@/features/auth'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import {
  AccessTargetSummary,
  type AccessTarget,
} from '@/features/access-management/components/offer-summary'
export function TeamStateFlow({
  accountId,
  title,
  description,
  target,
  destructive,
  authorityReady = true,
  onClose,
  onCommit,
  onSaved,
}: {
  accountId: string
  title: string
  description: string
  target: AccessTarget
  destructive: boolean
  authorityReady?: boolean
  onClose: () => void
  onCommit: (reason: string) => Promise<unknown>
  onSaved: () => void | Promise<void>
}) {
  const { t } = useAuthLanguage(),
    [commit] = useState(() => onCommit),
    [reason, setReason] = useState(''),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const reasonId = useId()
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        authorityReady={authorityReady}
        title={title}
        description={description}
        summary={
          <AccessTargetSummary
            target={target}
            facts={[
              {
                label: t('Reason', 'Alasan'),
                fullWidth: true,
                value: (
                  <span className="whitespace-pre-wrap">{reason.trim()}</span>
                ),
              },
            ]}
          />
        }
        destructive={destructive}
        actionLabel={title}
        onClose={() => setProof(false)}
        onCommit={async () => {
          await commit(reason.trim())
          await onSaved()
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={title}
      description={t(
        'Review this change before continuing to verification.',
        'Tinjau perubahan ini sebelum melanjutkan ke verifikasi.',
      )}
      review
      submitLabel={t('Continue', 'Lanjutkan')}
      destructive={destructive}
      busy={false}
      error={error}
      disabled={!reason.trim() || !authorityReady}
      onClose={onClose}
      onSubmit={() => {
        setError(null)
        setProof(true)
      }}
    >
      <AccessTargetSummary target={target}>
        <div className="flex items-start gap-2">
          {destructive ? (
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-destructive"
              aria-hidden
            />
          ) : (
            <Info
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
          )}
          <div className="min-w-0">
            <p
              className={cn(
                'text-xs font-semibold',
                destructive && 'text-destructive',
              )}
            >
              {t('Impact', 'Dampak')}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
        </div>
      </AccessTargetSummary>
      <div className="space-y-1.5">
        <Label htmlFor={reasonId}>{t('Reason', 'Alasan')}</Label>
        <Textarea
          id={reasonId}
          aria-describedby={reasonId + '-hint'}
          placeholder={t(
            'Explain the reason for this change',
            'Jelaskan alasan perubahan ini',
          )}
          className="min-h-28 resize-y"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          maxLength={500}
          rows={3}
        />
        <p
          id={reasonId + '-hint'}
          className="flex items-start justify-between gap-2 text-xs text-muted-foreground"
        >
          <span>
            {t(
              'Required for the audit history.',
              'Diperlukan untuk riwayat audit.',
            )}
          </span>
          <span className="shrink-0 tabular-nums">{reason.length}/500</span>
        </p>
      </div>
    </AccessActionDialog>
  )
}
