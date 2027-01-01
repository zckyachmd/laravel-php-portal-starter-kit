<?php

namespace App\Services\Operations;

use App\Enums\Exports\ExportFormat;
use App\Enums\Notifications\AccountNoticeType;
use App\Jobs\BuildOperationsExport;
use App\Models\OperationExport;
use App\Models\User;
use App\Queries\Announcements\AnnouncementReaderExportSource;
use App\Queries\Announcements\AnnouncementReadReceiptsQuery;
use App\Queries\Operations\OperationsLogQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Account\AccountPreferences;
use App\Services\Audit\WorkflowActivity;
use App\Services\Auth\PortalSession;
use App\Services\Exports\ExportDocument;
use App\Services\Exports\SpreadsheetRenderer;
use App\Services\Notifications\AccountNoticeRecorder;
use App\Services\Settings\OperationsPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\OperationsSettings;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use stdClass;
use Throwable;

final class OperationsExports
{
    public const COLUMNS = ['time', 'actor', 'action', 'target', 'module', 'scope', 'outcome'];

    private const MAX_ROWS = 2000;

    public function __construct(private readonly OperationsAccess $access, private readonly OperationsLogs $logs, private readonly OperationsLogQuery $events) {}

    public function available(): bool
    {
        return app(RuntimeSettings::class)->read(OperationsSettings::class)->exports_enabled && app(OperationsPolicy::class)->exportsCapable();
    }

    /** @return array{id:string,state:string,expires_at:string,format:string} */
    public function enqueue(User $actor, string $projection, ?string $workspace, array $filters, ?array $columns, ExportFormat $format = ExportFormat::Csv): array
    {
        abort_unless($this->available(), 503);
        abort_unless($this->access->can($actor, $projection, $workspace, export: true), 403);
        $scope = $this->access->scope($actor, $workspace, $filters['scope'] ?? 'all', $projection);
        $range = $this->access->range($actor, $filters, OperationsLogs::visibilityDays($projection));
        $columns ??= $projection === 'audit' ? array_values(array_diff(self::COLUMNS, ['outcome'])) : self::COLUMNS;
        abort_if($projection === 'audit' && in_array('outcome', $columns, true), 422);
        abort_unless(in_array($format->value, ExportFormat::supported(), true), 503);
        $id = (string) Str::uuid7();
        DB::transaction(function () use ($actor, $projection, $workspace, $filters, $columns, $scope, $range, $id, $format): void {
            AccessMutationLock::acquire();
            abort_unless($this->available(), 503);
            $current = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($this->access->can($current, $projection, $workspace, export: true) && $this->access->scope($current, $workspace, $scope, $projection) === $scope, 403);
            abort_if(OperationExport::query()->ownedBy($actor)->processing()->unexpired()->exists(), 409, 'A log export is already processing.');
            DB::table('operation_exports')->insert([
                'id' => $id, 'actor_user_id' => $actor->getKey(), 'projection' => $projection, 'workspace_team_id' => $workspace, 'scope_key' => $scope,
                'format' => $format->value,
                'filename' => ExportDocument::filename(($workspace === null ? 'logs-' : 'teams-').$projection, now()->setTimezone($range['timezone']), $format),
                'state' => 'queued', 'encrypted_filters' => Crypt::encryptString(json_encode(['filters' => [...$filters, 'scope' => $scope, 'from' => $range['from'], 'to' => $range['to'], '_timezone' => $range['timezone']], 'columns' => $columns], JSON_THROW_ON_ERROR)),
                'expires_at' => now()->addHours(app(RuntimeSettings::class)->read(OperationsSettings::class)->export_expiry_hours), 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->event($id, $actor, $scope, 'queued', $format);
        });
        try {
            Bus::dispatch(new BuildOperationsExport($id));
        } catch (Throwable) {
            $this->fail($id);
        }

        return $this->status($actor, $projection, $workspace, $id);
    }

    /** @return array{id:string,state:string,expires_at:string,format:string} */
    public function enqueueAnnouncementReaders(User $actor, ?string $workspace, string $announcementId, ExportFormat $format): array
    {
        abort_unless($this->available() && in_array($format->value, ExportFormat::supported(), true), 503);
        $id = (string) Str::uuid7();
        DB::transaction(function () use ($actor, $workspace, $announcementId, $format, $id): void {
            AccessMutationLock::acquire();
            $current = User::query()->useWritePdo()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($this->available(), 503);
            $source = app(AnnouncementReaderExportSource::class);
            $announcement = $source->authorize($current, $workspace, $announcementId);
            abort_if(OperationExport::query()->ownedBy($current)->processing()->unexpired()->exists(), 409, 'An export is already processing.');
            $timezone = app(AccountPreferences::class)->effective($current)['timezone'];
            $scope = $source->scopeLabel($announcement);
            DB::table('operation_exports')->insert([
                'id' => $id, 'actor_user_id' => $current->getKey(), 'projection' => AnnouncementReaderExportSource::PROJECTION,
                'workspace_team_id' => $workspace, 'scope_key' => $workspace ?? 'app', 'format' => $format->value,
                'filename' => ExportDocument::announcementReadersFilename($announcementId, $announcement->title, now()->setTimezone($timezone), $format),
                'state' => 'queued', 'encrypted_filters' => Crypt::encryptString(json_encode(['title' => $announcement->title, 'scope' => $scope, 'timezone' => $timezone], JSON_THROW_ON_ERROR)),
                'expires_at' => now()->addHours(app(RuntimeSettings::class)->read(OperationsSettings::class)->export_expiry_hours),
                'created_at' => now(), 'updated_at' => now(),
                'announcement_id' => $announcementId, 'publish_generation' => $announcement->publish_generation,
                'actor_access_revision' => $current->access_revision,
            ]);
            $this->event($id, $current, $workspace ?? 'app', 'queued', $format);
        });
        try {
            Bus::dispatch(new BuildOperationsExport($id));
        } catch (Throwable) {
            $this->fail($id);
        }

        return $this->status($actor, AnnouncementReaderExportSource::PROJECTION, $workspace, $id);
    }

    public function generate(string $id): void
    {
        try {
            $claim = DB::transaction(function () use ($id): ?array {
                AccessMutationLock::acquire();
                $row = DB::table('operation_exports')->where('id', $id)->lockForUpdate()->first();
                if ($row === null || $row->state !== 'queued' || CarbonImmutable::parse($row->expires_at)->isPast()) {
                    return null;
                }
                $actor = User::query()->whereKey($row->actor_user_id)->lockForUpdate()->firstOrFail();
                $this->authorizeStored($actor, $row);
                DB::table('operation_exports')->where('id', $id)->where('state', 'queued')->update(['state' => 'generating', 'updated_at' => now()]);

                return [$row, $actor];
            });
            if ($claim === null) {
                return;
            }
            [$row, $actor] = $claim;
            $payload = json_decode(Crypt::decryptString($row->encrypted_filters), true, 8, JSON_THROW_ON_ERROR);
            if ($row->projection === AnnouncementReaderExportSource::PROJECTION) {
                $source = app(AnnouncementReaderExportSource::class)->authorizeStored($actor, $row);
                $records = AnnouncementReadReceiptsQuery::query($source->announcement_id, (int) $source->publish_generation)
                    ->orderBy('receipt.first_read_at')->orderBy('receipt.user_id')->limit(self::MAX_ROWS + 1)->get();
                abort_if($records->count() > self::MAX_ROWS, 422);
                $format = ExportFormat::from($row->format);
                $data = app(SpreadsheetRenderer::class)->render($format, AnnouncementReaderExportSource::COLUMNS, (function () use ($records, $source, $payload) {
                    foreach ($records as $record) {
                        $reader = AnnouncementReadReceiptsQuery::project($record);
                        yield [
                            $source->announcement_id, $payload['title'], $payload['scope'], $reader['name'],
                            CarbonImmutable::parse($reader['first_read_at'])->setTimezone($payload['timezone']),
                        ];
                    }
                })());
            } else {
                $records = $this->events->filtered($actor, $row->projection, $row->workspace_team_id, $payload['filters'])->limit(self::MAX_ROWS + 1)->get();
                abort_if($records->count() > self::MAX_ROWS, 422);
                $format = ExportFormat::from($row->format);
                $data = app(SpreadsheetRenderer::class)->render($format, $payload['columns'], (function () use ($records, $row, $payload) {
                    foreach ($records as $record) {
                        $entry = $this->logs->present($record, $row->projection);
                        $values = [
                            'time' => CarbonImmutable::parse($entry['time'])->setTimezone($payload['filters']['_timezone']),
                            'actor' => $entry['actor']['label'], 'action' => $entry['action_label'], 'target' => $entry['target']['label'],
                            'module' => OperationEvents::MODULES[$entry['module']] ?? $entry['module'], 'scope' => $entry['scope']['label'], 'outcome' => $entry['outcome'] ?? '',
                        ];
                        yield array_map(fn ($column) => $values[$column], $payload['columns']);
                    }
                })());
            }
            DB::transaction(function () use ($id, $data, $format, $records): void {
                AccessMutationLock::acquire();
                $current = DB::table('operation_exports')->where('id', $id)->lockForUpdate()->first();
                abort_unless($current !== null && $current->state === 'generating' && CarbonImmutable::parse($current->expires_at)->isFuture(), 404);
                $actor = User::query()->whereKey($current->actor_user_id)->lockForUpdate()->firstOrFail();
                $this->authorizeStored($actor, $current);
                DB::table('operation_exports')->where('id', $id)->where('state', 'generating')->update([
                    'state' => 'ready', ($format === ExportFormat::Csv ? 'encrypted_csv' : 'encrypted_xlsx') => Crypt::encryptString($data), 'row_count' => $records->count(), 'updated_at' => now(),
                ]);
                $this->event($id, $actor, $current->scope_key, 'ready', $format, $records->count());
                try {
                    DB::transaction(fn () => app(AccountNoticeRecorder::class)->recordExportReady($actor, $id));
                } catch (Throwable) {
                    // A failed notice must not turn an otherwise ready export into a failed job;
                    // its notice and source link are rolled back together at the savepoint.
                    Log::warning('Export ready notice unavailable.');
                }
            });
        } catch (Throwable) {
            $this->fail($id);
        }
    }

    public function fail(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $row = DB::table('operation_exports')->where('id', $id)->lockForUpdate()->first();
            if ($row !== null && in_array($row->state, ['queued', 'generating'], true)) {
                DB::table('operation_exports')->where('id', $id)->update(['state' => 'failed', 'encrypted_csv' => null, 'encrypted_xlsx' => null, 'updated_at' => now()]);
                $this->event($id, null, $row->scope_key, 'failed', ExportFormat::from($row->format));
            }
        });
    }

    /** @return array{id:string,state:string,expires_at:string,format:string} */
    public function status(User $actor, string $projection, ?string $workspace, string $id): array
    {
        $row = $this->owned($actor, $projection, $workspace, $id);
        $this->authorizeStored($actor, $row);

        return ['id' => (string) $row->id, 'state' => $row->state === 'generating' ? 'queued' : $row->state, 'expires_at' => CarbonImmutable::parse($row->expires_at, 'UTC')->utc()->toIso8601String(), 'format' => $row->format];
    }

    public function announcementReadersStatus(User $actor, ?string $workspace, string $announcementId, string $exportId): array
    {
        $source = DB::table('operation_exports')->useWritePdo()->where('projection', AnnouncementReaderExportSource::PROJECTION)->where('id', $exportId)->where('announcement_id', $announcementId)->exists();
        abort_unless($source, 404);

        return $this->status($actor, AnnouncementReaderExportSource::PROJECTION, $workspace, $exportId);
    }

    public function download(User $actor, string $projection, ?string $workspace, string $id): ExportDocument
    {
        return DB::transaction(function () use ($actor, $projection, $workspace, $id): ExportDocument {
            AccessMutationLock::acquire();
            $fresh = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $row = $this->owned($fresh, $projection, $workspace, $id, lock: true);

            return $this->readDownload($fresh, $row, $projection.'.csv');
        });
    }

    /** @param list<string> $noticeIds @return array<string, array{export_feature:string,export_format:string}> */
    public function noticeDownloadPresentations(User $actor, array $noticeIds): array
    {
        if ($noticeIds === []) {
            return [];
        }

        return DB::transaction(function () use ($actor, $noticeIds): array {
            // Like announcement inbox presentation, resolve only current authority
            // under a shared read fence, never by retaining source metadata in notices.
            abort_unless(DB::table('access_locks')->useWritePdo()->where('id', 1)->sharedLock()->first() !== null, 503);
            $actor->refresh()->unsetRelations();
            $available = [];
            foreach ($this->noticeSources($actor)->whereIn('notice.id', $noticeIds)->get([
                'notice.id as notice_id', 'export.id', 'export.projection', 'export.workspace_team_id', 'export.scope_key', 'export.format',
                'export.announcement_id', 'export.publish_generation', 'export.actor_access_revision',
            ]) as $row) {
                try {
                    $this->authorizeStored($actor, $row);
                    $feature = match ($row->projection) {
                        'activity', 'audit' => ($row->workspace_team_id === null ? 'logs.' : 'teams.').$row->projection,
                        AnnouncementReaderExportSource::PROJECTION => 'announcements.readers',
                        default => null,
                    };
                    if ($feature !== null && in_array($row->format, ['csv', 'xlsx'], true)) {
                        $available[(string) $row->notice_id] = ['export_feature' => $feature, 'export_format' => $row->format];
                    }
                } catch (Throwable) {
                    // Never reveal why an export became unavailable.
                }
            }

            return $available;
        });
    }

    public function downloadFromNotice(User $actor, Request $request, string $noticeId): ExportDocument
    {
        return DB::transaction(function () use ($actor, $request, $noticeId): ExportDocument {
            AccessMutationLock::acquire();
            $fresh = User::query()->useWritePdo()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            abort_unless(in_array(app(PortalSession::class)->stateForUser($request, $fresh), ['authenticated', 'team_workspace'], true)
                && (int) $fresh->access_revision === (int) $actor->access_revision, 409);
            $source = $this->noticeSources($fresh)->where('notice.id', $noticeId)->first([
                'export.id', 'export.projection', 'export.workspace_team_id',
            ]);
            abort_unless($source !== null, 404);
            $row = $this->owned($fresh, $source->projection, $source->workspace_team_id, (string) $source->id, lock: true);

            return $this->readDownload($fresh, $row, 'operations-export.csv');
        });
    }

    private function noticeSources(User $actor): Builder
    {
        return DB::table('account_notices as notice')->useWritePdo()
            ->join('export_notice_sources as source', 'source.notice_id', '=', 'notice.id')
            ->join('operation_exports as export', 'export.id', '=', 'source.export_id')
            ->where('notice.user_id', $actor->getKey())->where('notice.type', AccountNoticeType::ExportReady->value)
            ->where('export.actor_user_id', $actor->getKey())->where('export.state', 'ready')
            ->where(function (Builder $query): void {
                $query->where(fn (Builder $q) => $q->where('export.format', 'csv')->whereNotNull('export.encrypted_csv'))
                    ->orWhere(fn (Builder $q) => $q->where('export.format', 'xlsx')->whereNotNull('export.encrypted_xlsx'));
            })->where('export.expires_at', '>', now());
    }

    private function readDownload(User $fresh, stdClass $row, string $legacyFilename): ExportDocument
    {
        $this->authorizeStored($fresh, $row);
        $format = ExportFormat::from($row->format);
        $encrypted = $format === ExportFormat::Csv ? $row->encrypted_csv : $row->encrypted_xlsx;
        abort_unless($row->state === 'ready' && is_string($encrypted), 409);
        abort_if($format === ExportFormat::Xlsx && ! is_string($row->filename), 409);
        $data = Crypt::decryptString($encrypted);
        $this->event((string) $row->id, $fresh, $row->scope_key, 'downloaded', $format, (int) $row->row_count);

        return new ExportDocument($data, $format, $row->filename ?? $legacyFilename);
    }

    /** Reuse source authorization, never expose the export identifier through the notice. */
    public function canNotifyReady(User $actor, string $id): bool
    {
        try {
            $row = OperationExport::query()->useWritePdo()->whereKey($id)
                ->ownedBy($actor)->where('state', 'ready')->unexpired()->toBase()->first();
            if ($row === null) {
                return false;
            }
            $this->authorizeStored($actor, $row);

            return true;
        } catch (Throwable) {
            return false;
        }
    }

    private function owned(User $actor, string $projection, ?string $workspace, string $id, bool $lock = false): stdClass
    {
        abort_unless($this->available() && ($projection === AnnouncementReaderExportSource::PROJECTION || $this->access->can($actor, $projection, $workspace, export: true)), 403);
        $query = OperationExport::query()->useWritePdo()->whereKey($id)->ownedBy($actor)->where('projection', $projection)->where('workspace_team_id', $workspace)->unexpired()->toBase();

        return ($lock ? $query->lockForUpdate() : $query)->firstOrFail();
    }

    private function authorizeStored(User $actor, stdClass $row): void
    {
        if ($row->projection === AnnouncementReaderExportSource::PROJECTION) {
            abort_unless($this->available(), 403);
            app(AnnouncementReaderExportSource::class)->authorizeStored($actor, $row);

            return;
        }
        abort_unless($this->available() && $this->access->can($actor, $row->projection, $row->workspace_team_id, export: true)
            && $this->access->scope($actor, $row->workspace_team_id, $row->scope_key, $row->projection) === $row->scope_key, 403);
    }

    private function event(string $id, ?User $actor, string $scope, string $action, ExportFormat $format, ?int $count = null): void
    {
        app(WorkflowActivity::class)->operationsExport($id, $actor, $scope, $action, $format->value, $count);
    }

    public function pruneExpired(): void
    {
        DB::table('operation_exports')->where('expires_at', '<=', now())->delete();
    }
}
