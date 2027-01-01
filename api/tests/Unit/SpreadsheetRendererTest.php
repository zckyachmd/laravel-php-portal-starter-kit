<?php

use App\Enums\Exports\ExportFormat;
use App\Services\Exports\ExportDocument;
use App\Services\Exports\SpreadsheetRenderer;
use Carbon\CarbonImmutable;
use Tests\TestCase;

uses(TestCase::class);

it('neutralizes untrusted CSV text while preserving the existing typed timezone projection', function (): void {
    $renderer = new SpreadsheetRenderer;
    $date = CarbonImmutable::parse('2026-12-28T08:30:00Z')->setTimezone('Asia/Jakarta');
    $csv = $renderer->render(ExportFormat::Csv, ['text', 'count', 'time'], [["\u{FEFF}=Example", -3, $date], ["\tExample", 1, null]]);
    expect($csv)->toContain("'\u{FEFF}=Example", '-3,2026-12-28T15:30:00+07:00', "' Example")->not->toContain("\t");
    expect(ExportDocument::filename('users-directory', $date, ExportFormat::Csv))->toBe('users-directory-20261228-153000+0700.csv');
});

it('writes an actual styled XLSX with inert text, typed number and local date, without external relationships', function (): void {
    $renderer = new SpreadsheetRenderer;
    $date = CarbonImmutable::parse('2026-12-28T08:30:00Z')->setTimezone('Asia/Jakarta');
    $bytes = $renderer->render(ExportFormat::Xlsx, ['name', 'count', 'time'], [['=Example', 42, $date], ['https://example.test/', 0, null]]);
    $temp = tempnam(sys_get_temp_dir(), 'portal-test-');
    try {
        file_put_contents($temp, $bytes);
        $zip = new ZipArchive;
        expect($zip->open($temp))->toBeTrue();
        $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $shared = $zip->getFromName('xl/sharedStrings.xml');
        $styles = $zip->getFromName('xl/styles.xml');
        expect($sheet)->toContain('t="s"', '<v>42</v>', 'state="frozen"', 'autoFilter')->not->toContain('<f>', '<hyperlink');
        expect($shared)->toContain('=Example', 'https://example.test/');
        expect($styles)->toContain('35507A', 'FFFFFF', '+07:00');
        expect($zip->locateName('xl/vbaProject.bin'))->toBeFalse();
        expect((string) $zip->getFromName('xl/worksheets/_rels/sheet1.xml.rels'))->not->toContain('TargetMode="External"', '/hyperlink');
        $zip->close();
    } finally {
        unlink($temp);
    }
});

it('requires reviewed forward recovery instead of dropping workbook data or format history', function (): void {
    $migration = require database_path('migrations/2027_01_01_000061_create_operation_exports_table.php');
    app()->instance('env', 'local');
    try {
        expect(fn () => $migration->down())->toThrow(RuntimeException::class, 'Restore the coherent backup for an installed database.');
    } finally {
        app()->instance('env', 'testing');
    }
});
