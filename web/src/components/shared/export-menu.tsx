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

export type ExportFormat = 'csv' | 'xlsx'
export interface ExportMenuProps {
  filterCount: number
  rowCount: number | null
  pending?: boolean
  onRequest: (format: ExportFormat) => void
}

export function ExportMenu({
  filterCount,
  rowCount,
  pending = false,
  onRequest,
}: ExportMenuProps) {
  const state = exportMenuState(filterCount, rowCount, pending)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-full min-w-0"
          disabled={pending}
        >
          <Download />
          Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(16rem,calc(100vw-2rem))]"
      >
        <DropdownMenuLabel>Export records</DropdownMenuLabel>
        {(['csv', 'xlsx'] as const).map((format) => (
          <DropdownMenuItem
            key={format}
            disabled={!state.canRequest}
            onSelect={() => onRequest(format)}
          >
            <FileSpreadsheet />
            {format.toUpperCase()}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <dl className="grid grid-cols-2 divide-x divide-border px-1 py-1.5">
          {state.stats.map(({ label, value }) => (
            <div key={label} className="min-w-0 px-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 break-words text-sm font-semibold tabular-nums text-foreground">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
