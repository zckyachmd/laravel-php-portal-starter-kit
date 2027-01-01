<?php

namespace App\Services\Exports;

use App\Enums\Exports\ExportFormat;
use DateTimeInterface;
use Illuminate\Filesystem\Filesystem;
use OpenSpout\Common\Entity\Cell;
use OpenSpout\Common\Entity\Cell\StringCell;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\AutoFilter;
use OpenSpout\Writer\XLSX\Entity\SheetView;
use OpenSpout\Writer\XLSX\Options;
use OpenSpout\Writer\XLSX\Writer;

final class SpreadsheetRenderer
{
    private const MAX_ROWS = 2000;

    private const MAX_BYTES = 8388608;

    /** @param list<string> $columns @param iterable<list<string|int|float|bool|DateTimeInterface|null>> $rows */
    public function render(ExportFormat $format, array $columns, iterable $rows): string
    {
        abort_unless(in_array($format->value, ExportFormat::supported(), true), 503);
        abort_unless(count($columns) >= 1 && count($columns) <= 50, 422);
        $stream = fopen('php://memory', 'w+b');
        abort_unless(is_resource($stream), 503);
        $temp = null;
        $writer = null;
        $opened = false;
        try {
            if ($format === ExportFormat::Xlsx) {
                // OpenSpout creates unencrypted work files. Keep them in a unique
                // owner-only directory and always clean up, never public storage.
                $temp = sys_get_temp_dir().'/portal-export-'.bin2hex(random_bytes(16));
                abort_unless(mkdir($temp, 0700), 503);
                $writer = new Writer(new Options(SHOULD_CREATE_NEW_SHEETS_AUTOMATICALLY: false, DEFAULT_ROW_HEIGHT: 18, tempFolder: $temp, SHOULD_USE_INLINE_STRINGS: false));
                $writer->openToStream($stream);
                $opened = true;
                $sheet = $writer->getCurrentSheet();
                $sheet->setName('Export');
                $sheet->setSheetView((new SheetView)->withFreezeRow(2));
                foreach ($columns as $index => $column) {
                    $sheet->setColumnWidth(in_array($column, ['time', 'created_at', 'last_sign_in_at', 'expires_at'], true) ? 31 : 24, $index + 1);
                }
                // Portal navigation accent (#35507a) on a white workbook with
                // a stable contrasting foreground, independent of OS dark mode.
                $headerStyle = (new Style)->withFontBold(true)->withFontColor('FFFFFF')->withBackgroundColor('35507A');
                $writer->addRow(new Row(array_map(fn (string $column) => new StringCell($column, $headerStyle), $columns)));
            } else {
                $this->csvRow($stream, $columns);
            }
            $count = 0;
            $rawBytes = 0;
            foreach ($rows as $row) {
                abort_if(++$count > self::MAX_ROWS || count($row) !== count($columns), 422);
                foreach ($row as $cell) {
                    $rawBytes += strlen($this->text($cell));
                }
                abort_if($rawBytes > self::MAX_BYTES, 422);
                if ($writer !== null) {
                    $writer->addRow(new Row(array_map($this->xlsxCell(...), $row)));
                } else {
                    $this->csvRow($stream, array_map($this->csvCell(...), $row));
                }
            }
            if ($writer !== null) {
                if ($count > 0) {
                    $writer->getCurrentSheet()->setAutoFilter(new AutoFilter(0, 1, count($columns) - 1, $count + 1));
                }
                $opened = false;
                $writer->close();
            }
            abort_if(ftell($stream) > self::MAX_BYTES, 422);
            rewind($stream);
            $data = stream_get_contents($stream);
            abort_unless(is_string($data), 503);

            return $data;
        } finally {
            try {
                if ($opened) {
                    $writer?->close();
                }
            } finally {
                fclose($stream);
                if ($temp !== null) {
                    app(Filesystem::class)->deleteDirectory($temp);
                }
            }
        }
    }

    private function text(string|int|float|bool|DateTimeInterface|null $cell): string
    {
        return match (true) {
            $cell instanceof DateTimeInterface => $cell->format(DATE_ATOM),
            is_bool($cell) => $cell ? 'true' : 'false',
            default => (string) $cell,
        };
    }

    private function csvCell(string|int|float|bool|DateTimeInterface|null $cell): string
    {
        $value = $this->text($cell);
        if (! is_string($cell)) {
            return $value;
        }
        $neutralize = preg_match('/\A(?:[\p{Z}\s\x{FEFF}\x00-\x1F]*[=+@-]|[\t\r\n])/u', $value) === 1;
        $value = preg_replace('/[\x00-\x1F\x7F]/u', ' ', $value) ?? '';

        return $neutralize ? "'".$value : $value;
    }

    private function xlsxCell(string|int|float|bool|DateTimeInterface|null $cell): Cell
    {
        if (is_string($cell)) {
            // Explicit text type, never inferred formulas or hyperlinks.
            return new StringCell(preg_replace('/[\x00-\x1F\x7F]/u', ' ', $cell) ?? '');
        }
        if ($cell instanceof DateTimeInterface) {
            // Excel stores local wall time without timezone; include the actual
            // offset in the cell number format, including DST transitions.
            return new Cell\DateTimeCell($cell, (new Style)->withFormat('yyyy-mm-dd hh:mm:ss "'.$cell->format('P').'"'));
        }

        return Cell::fromValue($cell, detectFormulas: false);
    }

    /** @param resource $stream @param list<string> $cells */
    private function csvRow($stream, array $cells): void
    {
        abort_unless(fputcsv($stream, $cells, ',', '"', '', "\r\n") !== false, 503);
        abort_if(ftell($stream) > self::MAX_BYTES, 422);
    }
}
