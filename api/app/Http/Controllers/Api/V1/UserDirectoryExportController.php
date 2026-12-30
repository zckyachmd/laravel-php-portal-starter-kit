<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Queries\Users\UserDirectoryQuery;
use App\Services\Account\AccountPreferences;
use App\Services\Exports\ExportDocument;
use App\Services\Exports\ExportFormat;
use App\Services\Exports\SpreadsheetRenderer;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class UserDirectoryExportController
{
    public const MAX_ROWS = 2000;

    /** @var list<string> */
    public const COLUMNS = ['name', 'username', 'email', 'email_verified', 'status', 'app_roles', 'team_count', 'last_sign_in_at', 'created_at'];

    public function __construct(
        private readonly PortalSession $portal,
        private readonly UserDirectoryQuery $directory,
        private readonly AccountPreferences $preferences,
        private readonly InstallationProfile $profile,
    ) {}

    public function __invoke(Request $request): Response
    {
        $actor = $this->authorize($request);
        if (array_diff(array_keys($request->all()), ['filters', 'columns', 'format']) !== []) {
            throw ValidationException::withMessages(['request' => ['Only directory filters and columns may be exported.']]);
        }

        $rules = [
            'format' => ['sometimes', Rule::in(ExportFormat::supported())],
            'filters' => ['present', 'array:q,status,role_id,sort,direction'],
            'columns' => ['required', 'array', 'list', 'min:1', 'max:'.count(self::COLUMNS)],
            'columns.*' => ['required', 'string', 'distinct:strict', Rule::in(self::COLUMNS)],
        ];
        foreach (UserDirectoryQuery::filterRules() as $key => $rule) {
            $rules['filters.'.$key] = $rule;
        }
        $validated = $request->validate($rules);

        $document = DB::transaction(function () use ($request, $actor, $validated): ExportDocument {
            AccessMutationLock::acquire();
            $lockedActor = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->authorize($request);
            abort_unless($lockedActor->isActive() && hash_equals($this->portal->credentialFingerprint($lockedActor), (string) $request->session()->get('portal.credential_proof')), 403);
            $columns = $validated['columns'];
            if (in_array('team_count', $columns, true) && $this->profile->verifyMarker() !== TeamsMode::TeamWorkspace) {
                throw ValidationException::withMessages(['columns' => ['Team columns are unavailable.']]);
            }

            $query = $this->directory->filtered($validated['filters']);
            $rows = $this->directory->ordered($query, $validated['filters'])->limit(self::MAX_ROWS + 1)->get($this->directory->summaryColumns());
            if ($rows->count() > self::MAX_ROWS) {
                throw ValidationException::withMessages(['filters' => ['Too many matching users. Narrow the filters before exporting.']]);
            }
            $timezone = $this->preferences->effective($lockedActor)['timezone'];
            $format = ExportFormat::from($validated['format'] ?? 'csv');
            $filename = ExportDocument::filename('users-directory', now()->setTimezone($timezone), $format);
            $data = app(SpreadsheetRenderer::class)->render($format, $columns, (function () use ($rows, $columns, $timezone) {
                foreach (array_chunk($rows->all(), 100) as $chunk) {
                    foreach ($this->directory->summaries($chunk) as $summary) {
                        yield array_map(fn (string $column) => $this->cell($summary, $column, $timezone), $columns);
                    }
                }
            })());
            DB::table('user_directory_export_events')->insert([
                'id' => (string) Str::uuid7(), 'actor_user_id' => $lockedActor->getKey(),
                'event' => 'users.exported', 'row_count' => $rows->count(), 'format' => $format->value, 'created_at' => now(),
            ]);

            return new ExportDocument($data, $format, $filename);
        });

        return $document->response();
    }

    private function authorize(Request $request): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        $permissions = $this->portal->grantedCapabilities($actor);
        abort_unless(in_array('users.view', $permissions, true) && in_array('users.export', $permissions, true), 403);

        return $actor;
    }

    /** @param array<string,mixed> $summary */
    private function cell(array $summary, string $column, string $timezone): string|int|bool|\DateTimeInterface|null
    {
        return match ($column) {
            'email_verified' => (bool) $summary[$column],
            'team_count' => (int) $summary[$column],
            'app_roles' => implode('; ', array_column($summary[$column], 'name')),
            'last_sign_in_at', 'created_at' => $summary[$column] === null ? null : Carbon::parse($summary[$column])->setTimezone($timezone),
            default => (string) ($summary[$column] ?? ''),
        };
    }
}
