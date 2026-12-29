import { DateRange } from '@/components/shared/date-field'
import { useAuthLanguage } from '@/features/auth'
import {
  dateLabel,
  dateOffset,
  dateWindowValid,
  type DateWindow,
} from '../operations-format'

export function OperationsDate({
  value,
  onChange,
  historyDays = 90,
  today,
  timezone,
}: {
  value: DateWindow
  onChange: (range: DateWindow) => void
  historyDays?: number
  today?: string
  timezone?: string
}) {
  const { t, language } = useAuthLanguage()
  const max = today ?? value.to
  const min = dateOffset(max, -(historyDays - 1))
  return (
    <DateRange
      label={t('Date range', 'Rentang tanggal')}
      start={value.from}
      end={value.to}
      min={min}
      max={max}
      toolbarText={
        dateLabel(value.from, language) + ' – ' + dateLabel(value.to, language)
      }
      help={
        t(
          'Choose within the last ' + historyDays + ' days.',
          'Pilih dalam ' + historyDays + ' hari terakhir.',
        ) + (timezone ? ' · ' + timezone : '')
      }
      validate={({ start, end }) =>
        dateWindowValid({ from: start, to: end }, historyDays, max)
      }
      dateMessages={{
        from: t('From', 'Dari'),
        to: t('To', 'Sampai'),
        cancel: t('Cancel', 'Batal'),
        done: t('Done', 'Selesai'),
        invalid: t('Enter valid dates.', 'Masukkan tanggal yang valid.'),
        reversed: t(
          'End must not precede start.',
          'Tanggal akhir tidak boleh mendahului awal.',
        ),
        outside: t(
          'Choose dates within the allowed period.',
          'Pilih tanggal dalam periode yang diizinkan.',
        ),
        selectStart: t('Select start date.', 'Pilih tanggal awal.'),
        selectEnd: t('Select end date.', 'Pilih tanggal akhir.'),
        selected: (days) =>
          t(
            days + (days === 1 ? ' day selected' : ' days selected'),
            days + ' hari dipilih',
          ),
      }}
      onChange={({ start, end }) => onChange({ from: start, to: end })}
    />
  )
}
