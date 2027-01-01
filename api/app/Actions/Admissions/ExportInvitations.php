<?php

namespace App\Actions\Admissions;

use App\Enums\Exports\ExportFormat;
use App\Models\Team;
use App\Queries\Admissions\InvitationRegistryQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\InvitationOfferAccess;
use App\Services\Access\InvitationRecord;
use App\Services\Account\AccountPreferences;
use App\Services\Audit\WorkflowActivity;
use App\Services\Auth\PortalSession;
use App\Services\Exports\ExportDocument;
use App\Services\Exports\SpreadsheetRenderer;
use App\Services\Settings\AccessSettings;
use App\Services\Teams\TeamAccess;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ExportInvitations
{
    private const EXPORT_MAX_ROWS = 2000;

    public function __construct(
        private readonly AccessSettings $settings,
        private readonly InvitationRegistryQuery $registry,
        private readonly InvitationOfferAccess $offers,
        private readonly InvitationRecord $records,
    ) {}

    /** Export only the selected Users console scope; Team workspace grants do not confer export authority. */
    public function execute(Request $request, ?string $teamId, array $filters, array $columns, ExportFormat $format = ExportFormat::Csv): ExportDocument
    {
        return DB::transaction(function () use ($request, $teamId, $filters, $columns, $format): ExportDocument {
            AccessMutationLock::acquire();
            [$actor] = $this->offers->manager($request, null, lock: true);
            abort_unless(in_array('users.export', app(PortalSession::class)->grantedCapabilities($actor), true), 403);
            if ($teamId !== null) {
                abort_unless(app(TeamAccess::class)->global($actor, TeamAccess::INVITATIONS), 403);
                $this->offers->manager($request, $teamId);
            }
            $policy = $this->settings->current();
            $query = $this->registry->filtered($this->records->scope($teamId), $filters, $policy);
            if ($teamId === null) {
                $query->leftJoin('roles as offered_role', 'offered_role.id', '=', 'invitations.app_role_id');
            } else {
                $query->leftJoin('team_roles as offered_role', function ($join): void {
                    $join->on('offered_role.id', '=', 'invitations.team_role_id')
                        ->on('offered_role.team_id', '=', 'invitations.team_id');
                });
            }
            // Select only fields used in the authorized list projection and state calculation.
            $rows = $query->select(['recipient.name as recipient_name', 'invitations.recipient_email', 'offered_role.name as role',
                'invitations.delivery_method', 'invitations.delivery_state', 'invitations.state', 'invitations.expires_at',
                'invitations.invitation_epoch'])->limit(self::EXPORT_MAX_ROWS + 1)->get();
            if ($rows->count() > self::EXPORT_MAX_ROWS) {
                throw ValidationException::withMessages(['filters' => ['Too many matching invitations. Narrow the filters before exporting.']]);
            }
            $timezone = app(AccountPreferences::class)->effective($actor)['timezone'];
            $filename = ExportDocument::filename('users-invitations', now()->setTimezone($timezone), $format);
            $data = app(SpreadsheetRenderer::class)->render($format, $columns, (function () use ($rows, $columns, $timezone, $policy) {
                foreach ($rows as $row) {
                    $cells = [
                        'recipient_name' => (string) ($row->recipient_name ?? ''),
                        'recipient_email' => (string) $row->recipient_email,
                        'role' => (string) ($row->role ?? ''),
                        'delivery_method' => (string) $row->delivery_method,
                        'delivery_state' => (string) $row->delivery_state,
                        'state' => $this->records->state($row, $policy),
                        'expires_at' => CarbonImmutable::parse($row->expires_at, 'UTC')->setTimezone($timezone),
                    ];
                    yield array_map(fn (string $column) => $cells[$column], $columns);
                }
            })());
            app(WorkflowActivity::class)->directoryExport($actor, 'invitations.exported', $format->value, $rows->count());

            return new ExportDocument($data, $format, $filename);
        });
    }
}
