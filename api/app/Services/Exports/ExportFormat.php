<?php

namespace App\Services\Exports;

use OpenSpout\Writer\XLSX\Writer;

enum ExportFormat: string
{
    case Csv = 'csv';
    case Xlsx = 'xlsx';

    public static function supported(): array
    {
        return class_exists(Writer::class)
            && extension_loaded('zip') && extension_loaded('xmlwriter') && extension_loaded('mbstring')
            ? ['csv', 'xlsx'] : ['csv'];
    }

    public function mime(): string
    {
        return match ($this) {
            self::Csv => 'text/csv; charset=UTF-8',
            self::Xlsx => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        };
    }
}
