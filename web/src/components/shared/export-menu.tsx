import { Download, FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { exportMenuState } from './export-state'

import type { ExportFormat } from '@/services/api/export-file'
export type { ExportFormat } from '@/services/api/export-file'
export interface ExportMenuProps {
  filterCount: number
  rowCount: number | null
  pending?: boolean
  formats?: readonly ExportFormat[]
  maxRows?: number
  overLimitDescription?: string
  locale?: 'en' | 'id'
  onRequest: (format: ExportFormat) => void
}

export function ExportMenu({
  filterCount,
  rowCount,
  pending = false,
  formats = ['csv'],
  maxRows,
  overLimitDescription,
  locale = 'en',
  onRequest,
}: ExportMenuProps) {
  const state = exportMenuState(filterCount, rowCount, pending)
  const t = (en: string, id: string) => (locale === 'id' ? id : en)
  const overLimit =
    maxRows !== undefined && rowCount !== null && rowCount > maxRows
  const canRequest = state.canRequest && !overLimit
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-full min-w-0 min-h-(--portal-control-height-sm)"
          disabled={pending}
        >
          <Download />
          {t('Export', 'Ekspor')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(16rem,calc(100vw-2rem))]"
      >
        <DropdownMenuLabel>
          {t('Export records', 'Ekspor data')}
        </DropdownMenuLabel>
        {formats.map((format) => (
          <DropdownMenuItem
            key={format}
            disabled={!canRequest}
            onSelect={() => onRequest(format)}
          >
            <FileSpreadsheet />
            {format.toUpperCase()}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {overLimit && (
          <p
            role="status"
            className="px-2 py-1.5 text-xs text-muted-foreground"
          >
            {overLimitDescription ??
              t(
                'Narrow your filters before exporting.',
                'Persempit filter sebelum mengekspor.',
              )}{' '}
            ({maxRows} {t('rows maximum', 'baris maksimum')})
          </p>
        )}
        <dl className="grid grid-cols-2 divide-x divide-border px-1 py-1.5">
          {state.stats.map(({ label, value }, index) => (
            <div key={label} className="min-w-0 px-2">
              <dt className="text-xs text-muted-foreground">
                {index === 0
                  ? t('Applied filters', 'Filter aktif')
                  : t('Matching rows', 'Data yang cocok')}
              </dt>
              <dd className="mt-0.5 break-words text-sm font-semibold tabular-nums text-foreground">
                {rowCount === null && index === 1
                  ? t('Checking…', 'Memeriksa…')
                  : value}
              </dd>
            </div>
          ))}
        </dl>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
