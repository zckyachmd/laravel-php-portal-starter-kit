import { useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { useAuthLanguage } from '@/features/auth'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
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
  target: string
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
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        authorityReady={authorityReady}
        title={title}
        description={description}
        summary={
          <div className="space-y-1 break-words">
            <p className="font-medium">{target}</p>
            <p className="text-muted-foreground">{reason}</p>
          </div>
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
      description={description}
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
      <p className="break-words font-medium">{target}</p>
      <div className="space-y-1.5">
        <Label htmlFor="team-change-reason">{t('Reason', 'Alasan')}</Label>
        <Textarea
          id="team-change-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          maxLength={500}
          rows={3}
        />
      </div>
    </AccessActionDialog>
  )
}
