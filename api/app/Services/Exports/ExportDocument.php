<?php

namespace App\Services\Exports;

use App\Enums\Exports\ExportFormat;
use DateTimeInterface;
use Illuminate\Http\Response;
use Illuminate\Support\Str;

final readonly class ExportDocument
{
    public function __construct(public string $bytes, public ExportFormat $format, public string $filename) {}

    public static function filename(string $feature, DateTimeInterface $time, ExportFormat $format): string
    {
        abort_unless(in_array($feature, ['users-directory', 'users-invitations', 'logs-activity', 'logs-audit', 'teams-activity', 'teams-audit'], true), 500);

        return $feature.'-'.$time->format('Ymd-HisO').'.'.$format->value;
    }

    public static function announcementReadersFilename(string $id, string $title, DateTimeInterface $time, ExportFormat $format): string
    {
        abort_unless(Str::isUuid($id), 500);
        $slug = mb_substr(Str::slug($title), 0, 10) ?: 'untitled';

        return 'announcements-readers-'.$slug.'-'.strtolower($id).'-'.$time->format('Ymd-HisO').'.'.$format->value;
    }

    public function response(): Response
    {
        abort_unless(preg_match('/\A(?:users-directory|users-invitations|logs-activity|logs-audit|teams-activity|teams-audit)-\d{8}-\d{6}[+-]\d{4}\.(?:csv|xlsx)\z/D', $this->filename) === 1
            || preg_match('/\Aannouncements-readers-[a-z0-9-]{1,10}-[a-f0-9-]{36}-\d{8}-\d{6}[+-]\d{4}\.(?:csv|xlsx)\z/D', $this->filename) === 1
            || ($this->format === ExportFormat::Csv && in_array($this->filename, ['activity.csv', 'audit.csv', 'operations-export.csv'], true)), 500);
        abort_unless(str_ends_with($this->filename, '.'.$this->format->value), 500);

        return response($this->bytes, 200, [
            'Content-Type' => $this->format->mime(),
            'Content-Disposition' => 'attachment; filename="'.$this->filename.'"',
            'Cache-Control' => 'no-store, private',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
