import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useAuthLanguage } from '@/features/auth'
import type { MfaRule } from '@/services/api/generated/mfaRule'
import type { MfaRuleTarget } from '@/services/api/generated/mfaRuleTarget'
import { ruleKey } from '../api/authentication-settings-client'

export function MfaRuleEditor({
  rules,
  targets,
  teams,
  disabled,
  canManage,
  onChange,
}: {
  rules: MfaRule[]
  targets: MfaRuleTarget[]
  teams: boolean
  disabled: boolean
  canManage: boolean
  onChange: (rules: MfaRule[]) => void
}) {
  const { t } = useAuthLanguage()
  const [open, setOpen] = useState(false)
  const [teamId, setTeamId] = useState('')
  const [roleKey, setRoleKey] = useState('')
  const typeLabel = (value: MfaRule['kind']) =>
    value === 'app_role'
      ? t('App Role', 'Peran aplikasi')
      : value === 'team'
        ? t('Team', 'Tim')
        : t('Team + Role', 'Tim + Peran')
  const name = (target: MfaRuleTarget) =>
    target.team_label ? target.team_label + ' · ' + target.label : target.label
  const teamChoices = teams
    ? targets.filter((target) => target.kind === 'team')
    : []
  const selectedTeam = teamChoices.find((target) => ruleKey(target) === teamId)
  const roleChoices = targets.filter((target) =>
    selectedTeam
      ? target.kind === 'team_role' && target.team_id === selectedTeam.team_id
      : target.kind === 'app_role',
  )
  const selectedRole = roleChoices.find((target) => ruleKey(target) === roleKey)
  const candidate =
    (teamId && !selectedTeam) || (roleKey && !selectedRole)
      ? null
      : (selectedRole ?? selectedTeam ?? null)
  const duplicate =
    candidate !== null &&
    rules.some((rule) => ruleKey(rule) === ruleKey(candidate))
  const canAdd =
    canManage && !disabled && !!candidate && !duplicate && rules.length < 100

  function changeOpen(value: boolean) {
    if (value && (disabled || !canManage || rules.length >= 100)) return
    setTeamId('')
    setRoleKey('')
    setOpen(value)
  }

  function add() {
    if (!canAdd || !candidate) return
    const { kind, app_role_id, team_id, team_role_id } = candidate
    onChange([...rules, { kind, app_role_id, team_id, team_role_id }])
    changeOpen(false)
  }

  return (
    <section
      className="space-y-4 border-t pt-4"
      aria-labelledby="mfa-targets-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 id="mfa-targets-title" className="font-semibold">
            {t('Targeted requirements', 'Kewajiban berdasarkan target')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'Require MFA for selected active team memberships or effective roles.',
              'Wajibkan MFA untuk keanggotaan tim aktif atau peran efektif yang dipilih.',
            )}
          </p>
        </div>
        {canManage && (
          <Dialog open={open} onOpenChange={changeOpen}>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                disabled={disabled || rules.length >= 100}
              >
                <Plus aria-hidden="true" />
                {t('Add rule', 'Tambah aturan')}
              </Button>
            </DialogTrigger>
            <DialogContent size="md">
              <DialogHeader>
                <DialogTitle>
                  {t('Add targeted rule', 'Tambah aturan berdasarkan target')}
                </DialogTitle>
                <DialogDescription>
                  {t(
                    'Require MFA for accounts that match the selected conditions.',
                    'Wajibkan MFA untuk akun yang cocok dengan kondisi terpilih.',
                  )}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 min-w-0">
                {teams && (
                  <div className="space-y-2 min-w-0">
                    <Label htmlFor="mfa-team">
                      {t('Team (optional)', 'Tim (opsional)')}
                    </Label>
                    <Select
                      value={teamId || 'any'}
                      disabled={disabled}
                      onValueChange={(value) => {
                        setTeamId(value === 'any' ? '' : value)
                        setRoleKey('')
                      }}
                    >
                      <SelectTrigger id="mfa-team" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">
                          {t('Any team', 'Tim apa saja')}
                        </SelectItem>
                        {teamChoices.map((target) => (
                          <SelectItem
                            key={ruleKey(target)}
                            value={ruleKey(target)}
                          >
                            {target.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'Matches active members of the selected team.',
                        'Cocok dengan anggota aktif tim yang dipilih.',
                      )}
                    </p>
                  </div>
                )}
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="mfa-role">
                    {selectedTeam
                      ? t('Role (optional)', 'Peran (opsional)')
                      : t('Application role', 'Peran aplikasi')}
                  </Label>
                  <Select
                    value={roleKey || 'any'}
                    disabled={disabled}
                    onValueChange={(value) =>
                      setRoleKey(value === 'any' ? '' : value)
                    }
                  >
                    <SelectTrigger id="mfa-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">
                        {selectedTeam
                          ? t('Any role', 'Peran apa saja')
                          : t(
                              'Select an application role',
                              'Pilih peran aplikasi',
                            )}
                      </SelectItem>
                      {roleChoices.map((target) => (
                        <SelectItem
                          key={ruleKey(target)}
                          value={ruleKey(target)}
                        >
                          {target.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {selectedTeam
                      ? t(
                          'Choose a role belonging to the selected team.',
                          'Pilih peran yang berada dalam tim terpilih.',
                        )
                      : t(
                          'Choose an effective application role.',
                          'Pilih peran aplikasi yang efektif.',
                        )}
                  </p>
                </div>
                <div
                  className="rounded-lg border bg-muted/35 p-3 space-y-1"
                  role="status"
                >
                  <p className="font-medium">
                    {t('Rule match', 'Kecocokan aturan')}
                  </p>
                  <p className="text-sm text-muted-foreground break-words">
                    {selectedTeam && selectedRole
                      ? t(
                          `Active members of ${selectedTeam.label} AND holders of ${selectedRole.label} in that team.`,
                          `Anggota aktif ${selectedTeam.label} DAN pemegang peran ${selectedRole.label} dalam tim tersebut.`,
                        )
                      : selectedTeam
                        ? t(
                            `All active members of ${selectedTeam.label}.`,
                            `Seluruh anggota aktif ${selectedTeam.label}.`,
                          )
                        : selectedRole
                          ? t(
                              `Accounts with the effective ${selectedRole.label} application role.`,
                              `Akun dengan peran aplikasi efektif ${selectedRole.label}.`,
                            )
                          : teams
                            ? t(
                                'Select a team, a role, or both.',
                                'Pilih tim, peran, atau keduanya.',
                              )
                            : t(
                                'Select an application role.',
                                'Pilih peran aplikasi.',
                              )}
                  </p>
                </div>
                {duplicate && (
                  <p className="text-sm text-destructive" role="alert">
                    {t(
                      'This rule is already in the draft.',
                      'Aturan ini sudah ada dalam draf.',
                    )}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Adding a rule only changes this draft. Save the policy and verify your identity to apply it.',
                    'Menambahkan aturan hanya mengubah draf ini. Simpan kebijakan dan verifikasi identitas untuk menerapkannya.',
                  )}
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => changeOpen(false)}>
                  {t('Cancel', 'Batal')}
                </Button>
                <Button disabled={!canAdd} onClick={add}>
                  {t('Add rule', 'Tambah aturan')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
      {rules.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          {t(
            'No targeted rules configured.',
            'Belum ada aturan berdasarkan target.',
          )}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rules.map((rule) => {
            const target = targets.find(
              (item) => ruleKey(item) === ruleKey(rule),
            )
            return (
              <li
                key={ruleKey(rule)}
                className="flex items-start justify-between gap-3 p-3 min-w-0"
              >
                <div className="min-w-0 space-y-1">
                  <p className="break-words font-medium">
                    {target
                      ? name(target)
                      : t('Unavailable target', 'Target tidak tersedia')}
                  </p>
                  <Badge variant="outline">{typeLabel(rule.kind)}</Badge>
                  {!target && (
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'Not eligible for new selections. Remove this rule if it is no longer needed.',
                        'Tidak tersedia untuk pilihan baru. Hapus aturan ini jika tidak diperlukan.',
                      )}
                    </p>
                  )}
                </div>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={
                      t('Remove rule', 'Hapus aturan') +
                      ': ' +
                      (target ? name(target) : typeLabel(rule.kind))
                    }
                    disabled={disabled}
                    onClick={() =>
                      onChange(
                        rules.filter((item) => ruleKey(item) !== ruleKey(rule)),
                      )
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        {t(
          'Match any rule (OR). A Team + Role rule requires both conditions (AND). Rules do not grant access.',
          'Cocokkan salah satu aturan (OR). Aturan Tim + Peran memerlukan kedua kondisi (AND). Aturan tidak memberikan akses.',
        )}
        {!teams &&
          ' ' +
            t(
              'Teams mode is off. Only application roles are available.',
              'Mode Teams nonaktif. Hanya peran aplikasi yang tersedia.',
            )}
      </p>
    </section>
  )
}
