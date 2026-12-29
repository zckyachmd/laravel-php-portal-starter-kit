import { useState } from 'react'
import { CalendarDays, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { DateRange } from '@/components/shared/date-field'
import { useAuthLanguage } from '@/features/auth'
import {
  dateLabel,
  dateWindowValid,
  type DateWindow,
} from '../operations-format'
export function OperationsDate({
  value,
  onChange,
  historyDays = 90,
  today,
}: {
  value: DateWindow
  onChange: (range: DateWindow) => void
  historyDays?: number
  today?: string
}) {
  const { t, language } = useAuthLanguage(),
    [open, setOpen] = useState(false),
    [draft, setDraft] = useState(value)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value)
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-label={t('Date range', 'Rentang tanggal')}
          className="min-h-11 w-full min-w-0 justify-between px-3"
        >
          <CalendarDays aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 whitespace-normal text-xs">
            {dateLabel(value.from, language)} – {dateLabel(value.to, language)}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(22rem,calc(100vw-2rem))] space-y-3 p-3"
      >
        <DateRange
          label={t('Period', 'Periode')}
          start={draft.from}
          end={draft.to}
          onChange={({ start, end }) => setDraft({ from: start, to: end })}
        />
        <p className="text-xs text-muted-foreground">
          {t(
            'Choose within the last ' + historyDays + ' days.',
            'Pilih dalam ' + historyDays + ' hari terakhir.',
          )}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('Cancel', 'Batal')}
          </Button>
          <Button
            disabled={!dateWindowValid(draft, historyDays, today)}
            onClick={() => {
              onChange(draft)
              setOpen(false)
            }}
          >
            {t('Apply', 'Terapkan')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
