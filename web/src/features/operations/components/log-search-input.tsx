import { useAuthLanguage } from '@/features/auth'
import type { LogFilters, Option, Projection } from '../api/operations-client'
import {
  clearLogConditions,
  logActorKinds,
  logTargetTypes,
  logChangedKeys,
  logConditionPatch,
  validEventReference,
  type LogConditionKey,
} from '../log-advanced-fields'

import {
  FilterSearchInput,
  type SearchField,
} from '@/components/shared/filter-search-input'

export function LogSearchInput({
  kind,
  filters,
  actions,
  allowChanged,
  shortRange,
  placeholder,
  canClear,
  onClear,
  onApply,
}: {
  kind: Projection
  filters: LogFilters
  actions: Option[]
  allowChanged: boolean
  shortRange: boolean
  placeholder: string
  canClear: boolean
  onClear: () => void
  onApply: (filters: Partial<LogFilters>) => void
}) {
  const { t } = useAuthLanguage()
  const choices = (keys: readonly string[]) =>
    keys.map((key) => ({ key, label: key.replaceAll('_', ' ') }))
  const fields: SearchField<LogConditionKey>[] = [
    {
      key: 'actor_kind',
      label: t('Actor kind', 'Jenis pelaku'),
      choices: logActorKinds.map((key) => ({
        key,
        label: key === 'account' ? t('Account', 'Akun') : t('System', 'Sistem'),
      })),
    },
    {
      key: 'target_type',
      label: t('Target type', 'Jenis target'),
      choices: choices(logTargetTypes),
    },
    {
      key: 'action',
      label: t('Event type', 'Jenis peristiwa'),
      choices: actions,
    },
    {
      key: 'event_ref',
      label: t('Event reference', 'Referensi peristiwa'),
      input: {
        label: t('Event reference', 'Referensi peristiwa'),
        placeholder: 'source:identifier',
        maxLength: 80,
        validate: validEventReference,
      },
    },
    ...(kind === 'audit'
      ? [
          {
            key: 'changed_key' as const,
            label: t('Changed field', 'Field berubah'),
            choices: logChangedKeys.map((key) => ({ key, label: key })),
            disabled: !allowChanged || !shortRange,
            note: !allowChanged
              ? t('Requires detail access.', 'Perlu akses detail.')
              : !shortRange
                ? t('Max. 31-day date range.', 'Rentang maksimal 31 hari.')
                : t(
                    'CSV export unavailable for this field.',
                    'Ekspor CSV tidak tersedia untuk field ini.',
                  ),
          },
        ]
      : []),
  ]

  return (
    <FilterSearchInput
      fields={fields.map((field) => ({ ...field, value: filters[field.key] }))}
      search={filters.search}
      placeholder={placeholder}
      canClear={canClear}
      onClear={onClear}
      onTextChange={(search) =>
        onApply({ search: [...search].slice(0, 100).join('') })
      }
      onClearConditions={() => onApply(clearLogConditions())}
      onConditionChange={(key, value) => {
        const patch = logConditionPatch(
          key,
          value,
          actions.map((action) => action.key),
          kind === 'audit' && allowChanged && shortRange,
        )
        if (patch) onApply(patch)
      }}
      t={t}
    />
  )
}
