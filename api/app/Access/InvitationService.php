<?php

namespace App\Access;

use App\Actions\Admissions\MutateInvitation;
use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Auth\PortalUrl;
use App\Auth\VerificationLink;
use App\Models\Team;
use App\Models\User;
use App\Notifications\PortalInvitation;
use App\Queries\Admissions\InvitationRegistryQuery;
use App\Services\Access\InvitationRecord;
use App\Services\Account\AccountPreferences;
use App\Services\Exports\ExportDocument;
use App\Services\Exports\ExportFormat;
use App\Services\Exports\SpreadsheetRenderer;
use App\Teams\TeamAccess;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

final class InvitationService
{
    public const EXPORT_COLUMNS = ['recipient_name', 'recipient_email', 'role', 'delivery_method', 'delivery_state', 'state', 'expires_at'];

    private const EXPORT_MAX_ROWS = 2000;

    private const CLAIM = 'portal.invitation_claim';

    private const INTENT = 'portal.invitation_intent';

    public function __construct(private readonly AdmissionAccess $access, private readonly AccessSettings $settings, private readonly AccessRequestService $requests, private readonly JoinCodeService $joinCodes, private readonly InvitationRegistryQuery $registry, private readonly InvitationOfferAccess $offers, private readonly InvitationRecord $records, private readonly MutateInvitation $mutations) {}

    public function available(): bool
    {
        return $this->offers->available();
    }

    public function emailAvailable(): bool
    {
        return $this->records->emailAvailable();
    }

    public function listing(Request $request, ?string $teamId, array $filters): array
    {
        [$actor, $team, $workspace] = $this->offers->manager($request, $teamId);
        $policy = $this->settings->current();
        $query = $this->registry->filtered($this->records->scope($teamId), $filters, $policy);
        $total = $query->getCountForPagination();
        $page = $query->paginate(30, page: min((int) ($filters['page'] ?? 1), max(1, (int) ceil($total / 30))), total: $total);

        return ['data' => array_map(fn (stdClass $row) => $this->records->present($row, $policy, $actor, $team, $workspace), $page->items()), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $total,
            'can_issue' => $policy['invitation_enabled'] && ($team === null || $team->active), 'can_issue_new_account' => $policy['invitation_enabled'] && ($team === null || $team->active) && $this->offers->canProvision($actor, $workspace), 'email_available' => $this->records->emailAvailable()];
    }

    /** The same effective-state filter and manager boundary as the application listing. */
    public function pendingApplicationCount(Request $request): int
    {
        $this->offers->manager($request, null);

        return $this->registry->filtered($this->records->scope(null), ['state' => 'pending'], $this->settings->current())->getCountForPagination();
    }

    /** Export only the selected Users console scope; Team workspace grants do not confer export authority. */
    public function export(Request $request, ?string $teamId, array $filters, array $columns, ExportFormat $format = ExportFormat::Csv): ExportDocument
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
                $query->leftJoin('roles as offered_role', 'offered_role.id', '=', 'portal_invitations.app_role_id');
            } else {
                $query->leftJoin('team_roles as offered_role', function ($join): void {
                    $join->on('offered_role.id', '=', 'portal_invitations.team_role_id')
                        ->on('offered_role.team_id', '=', 'portal_invitations.team_id');
                });
            }
            // Select only fields used in the authorized list projection and state calculation.
            $rows = $query->select(['recipient.name as recipient_name', 'portal_invitations.recipient_email', 'offered_role.name as role',
                'portal_invitations.delivery_method', 'portal_invitations.delivery_state', 'portal_invitations.state', 'portal_invitations.expires_at',
                'portal_invitations.invitation_epoch'])->limit(self::EXPORT_MAX_ROWS + 1)->get();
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
            DB::table('user_directory_export_events')->insert([
                'id' => (string) Str::uuid7(), 'actor_user_id' => $actor->getKey(), 'event' => 'invitations.exported',
                'row_count' => $rows->count(), 'format' => $format->value, 'created_at' => now(),
            ]);

            return new ExportDocument($data, $format, $filename);
        });
    }

    public function recipients(Request $request, ?string $teamId, string $search): array
    {
        [$actor, $team, $workspace] = $this->offers->manager($request, $teamId);
        $search = Str::lower(trim($search));
        if ($search === '') {
            return ['items' => []];
        }
        $query = User::query()->useWritePdo()->whereNull('deactivated_at')->whereNotNull('email_verified_at')->where('id', '<>', $actor->getKey());
        // Team-scoped actors may locate a known recipient email without enumerating the global directory.
        if (! $workspace && ($team === null || $actor->hasPermissionTo('users.view'))) {
            $query->where(fn ($q) => $q->whereRaw('LOWER(email) = ?', [$search])->orWhereRaw('LOWER(username) = ?', [$search]));
        } else {
            $query->whereRaw('LOWER(email) = ?', [$search]);
        }
        $users = $query->limit(2)->get();
        if ($users->count() !== 1 || ! $this->offers->recipientEligibleForLookup($users->first(), $team) || ($team === null && ! $this->offers->appAccountAuthority($actor, $users->first()))) {
            return ['items' => []];
        }
        $user = $users->first();

        return ['items' => [['id' => (string) $user->getKey(), 'name' => $user->name, 'email' => $user->email]]];
    }

    public function eligibleRoles(Request $request, ?string $teamId, array $input, string $search): array
    {
        [$actor, $team, $workspace] = $this->offers->manager($request, $teamId);
        $new = ($input['recipient_kind'] ?? 'registered') === 'new_account';
        $recipient = $new ? null : $this->offers->recipient($input['recipient_id']);
        if ($recipient === null) {
            $this->offers->assertProvision($actor, $workspace, Str::lower($input['recipient_email']));
        } else {
            abort_if($actor->is($recipient) || ! $recipient->isActive() || ! $recipient->hasVerifiedEmail() || ! $this->offers->recipientEligibleForLookup($recipient, $team) || ($team === null && ! $this->offers->appAccountAuthority($actor, $recipient)), 409, 'The account is not eligible.');
        }
        $roles = $team === null ? DB::table('roles')->join('app_role_definitions as definition', 'definition.role_id', '=', 'roles.id')->where('roles.guard_name', 'web')->whereNull('definition.system_kind')->whereNull('definition.archived_at')->select('roles.id', 'roles.name')
            : DB::table('team_roles')->where('team_id', $team->getKey())->where('active', true)->select('id', 'name');
        if ($search !== '') {
            $roles->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$this->pattern($search)]);
        }
        $items = [];
        foreach ($roles->orderBy('name')->orderBy($team === null ? 'roles.id' : 'id')->limit(100)->get() as $record) {
            try {
                $role = $this->access->role($actor, $team, (string) $record->id, invitation: true, workspace: $workspace);
                if ($recipient === null) {
                    $this->offers->assertNewRole($team, $role['permissions']);
                } else {
                    $this->access->eligible($recipient, $team, $role['permissions'], (string) $record->id, allowTeamOnly: $team !== null);
                }
                $items[] = ['id' => (string) $record->id, 'name' => $role['name'], 'definition_version' => $role['version']];
            } catch (HttpExceptionInterface $error) {
                if ($error->getStatusCode() >= 500) {
                    throw $error;
                }
            } catch (ValidationException|ModelNotFoundException) {
                continue;
            }
        }

        return ['items' => $items];
    }

    public function issue(Request $request, ?string $teamId, array $input): array
    {
        return $this->mutations->issue($request, $teamId, $input);
    }

    public function rotate(Request $request, ?string $teamId, string $id, int $version, int $hours): array
    {
        return $this->mutations->rotate($request, $teamId, $id, $version, $hours);
    }

    public function revoke(Request $request, ?string $teamId, string $id, int $version, string $reason): array
    {
        return $this->mutations->revoke($request, $teamId, $id, $version, $reason);
    }

    /** Close only equivalent offers after an explicit direct assignment in the same transaction. */
    public function supersedeByDirectAssignmentLocked(User $actor, User $recipient, ?Team $team, array $roleIds): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Invitation reconciliation requires a transaction.');
        if ($roleIds === [] || ! $this->available()) {
            return;
        }
        $rows = $this->records->scope($team === null ? null : (string) $team->getKey())->where('recipient_user_id', $recipient->getKey())->where('state', 'pending')
            ->whereIn($team === null ? 'app_role_id' : 'team_role_id', $roleIds)->lockForUpdate()->get();
        $policy = $this->settings->current(lock: true);
        foreach ($rows as $row) {
            if ($this->records->state($row, $policy) === 'pending') {
                $this->records->resolve($row, $actor, 'superseded');
            }
        }
    }

    public function invalidateTeamLocked(User $actor, Team $team): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Invitation reconciliation requires a transaction.');
        if (! $this->available()) {
            return;
        }
        foreach ($this->records->scope((string) $team->getKey())->where('state', 'pending')->lockForUpdate()->get() as $row) {
            $this->records->resolve($row, $actor, 'invalidated');
        }
    }

    public function prepare(Request $request, string $code): void
    {
        $request->session()->forget(self::CLAIM);
        $this->joinCodes->clear($request);
        // Preserve UI continuation independently of code validity or delivery type.
        $request->session()->put(self::INTENT, true);
        if (! $this->available()) {
            return;
        }
        $policy = $this->settings->current();
        $row = DB::table('portal_invitations')->useWritePdo()->where('token_digest', $this->records->digest($code))->first(['id', 'generation', 'state', 'expires_at', 'invitation_epoch']);
        if ($row !== null && $this->records->state($row, $policy) === 'pending') {
            $request->session()->put(self::CLAIM, ['id' => (string) $row->id, 'generation' => (int) $row->generation]);
        } else {
            $this->joinCodes->prepare($request, $code);
        }
    }

    /**
     * Fortify creates the account with its ordinary validation, email-verification
     * event and login. Lock the current invitation and bind the new identity in
     * the same transaction; no grant is made here.
     */
    public function register(Request $request, Closure $registration): Response
    {
        abort_unless($this->available(), 404, 'Invitation unavailable.');
        $portal = app(PortalSession::class);

        return DB::transaction(function () use ($request, $registration, $portal): Response {
            AccessMutationLock::acquire();
            $policy = $this->settings->current(lock: true);
            $claim = $request->session()->get(self::CLAIM);
            abort_unless(is_array($claim) && is_string($claim['id'] ?? null) && is_int($claim['generation'] ?? null), 404, 'Invitation unavailable.');
            $row = DB::table('portal_invitations')->where('id', $claim['id'])->where('generation', $claim['generation'])->lockForUpdate()->first();
            abort_unless($row !== null && $row->recipient_kind === 'new_account' && $row->recipient_user_id === null
                && $this->records->state($row, $policy) === 'pending' && hash_equals($row->recipient_email, (string) $request->input('email')), 404, 'Invitation unavailable.');
            $this->offers->reviewUnbound($row, lock: true);
            abort_if((int) $row->version >= 9007199254740990, 404, 'Invitation unavailable.');

            $response = $registration($request);
            $recipient = $portal->user();
            abort_unless($recipient !== null && $recipient->isActive() && ! $recipient->hasVerifiedEmail()
                && hash_equals($row->recipient_email, $recipient->email), 404, 'Invitation unavailable.');
            $version = (int) $row->version + 1;
            $this->records->change($row, ['recipient_user_id' => $recipient->getKey(), 'version' => $version]);
            $this->access->record('invitation', (string) $row->id, $recipient, 'account_created', $version);
            $portal->recordCredentialProof($request, $recipient);

            return $response;
        });
    }

    public function hasPreparedIntent(Request $request): bool
    {
        return $request->session()->get(self::INTENT) === true;
    }

    public function clear(Request $request): void
    {
        $request->session()->forget([self::CLAIM, self::INTENT]);
        $this->joinCodes->clear($request);
    }

    public function review(Request $request): array
    {
        if ($this->joinCodes->hasClaim($request)) {
            return $this->joinCodes->review($request);
        }
        abort_unless($this->available(), 404);
        $recipient = $this->access->actor($request);
        $row = $this->claim($request, $recipient);
        $policy = $this->settings->current();
        abort_unless($this->records->state($row, $policy) === 'pending', 404);
        $this->offers->reviewOffer($recipient, $row);

        return ['invitation' => ['id' => (string) $row->id, 'scope' => $row->scope, 'team_name' => $this->records->teamName($row), 'role_name' => $this->records->roleName($row), 'version' => (int) $row->version, 'expires_at' => $this->records->time($row->expires_at), 'kind' => 'personal']];
    }

    public function decide(Request $request, int $version, bool $accept): void
    {
        if ($this->joinCodes->hasClaim($request)) {
            $this->joinCodes->decide($request, $version, $accept);
            $request->session()->forget(self::INTENT);

            return;
        }
        abort_unless($this->available(), 404);
        DB::transaction(function () use ($request, $version, $accept): void {
            AccessMutationLock::acquire();
            $recipient = $this->access->actor($request, lock: true);
            $row = $this->claim($request, $recipient, lock: true);
            $policy = $this->settings->current(lock: true);
            abort_unless($this->records->state($row, $policy) === 'pending', 404);
            $this->records->assertPending($row, $version, $policy);
            [$issuer, $team] = $this->offers->reviewOffer($recipient, $row, lock: true);
            if ($accept) {
                $this->access->grantLocked($issuer, $recipient, $team, $this->offers->roleId($row), 'invitation_accepted');
                $this->requests->supersedeByDirectAssignmentLocked($issuer, $recipient->fresh(), $team);
            }
            $this->records->resolve($row, $recipient, $accept ? 'accepted' : 'declined', bind: $row->recipient_user_id === null ? $recipient : null);
        });
        $this->clear($request);
    }

    public function deliver(string $id, int $generation, string $code): void
    {
        try {
            // Claim once under the same authorization lock used by all admission changes.
            // SMTP I/O runs outside the transaction, so a slow transport cannot block access mutations.
            $claimed = DB::transaction(function () use ($id, $generation, $code): bool {
                AccessMutationLock::acquire();
                $row = DB::table('portal_invitations')->where('id', $id)->lockForUpdate()->first();
                if (! $this->deliveryMatches($row, $generation, $code, 0)) {
                    return false;
                }
                $policy = $this->settings->current(lock: true);
                if ($this->records->state($row, $policy) !== 'pending') {
                    return false;
                }
                if (! $this->records->emailAvailable() || $this->deliveryRecipient($row) === null) {
                    $this->records->deliveryStatus($row, 'failed');

                    return false;
                }
                $next = (int) $row->version + 1;
                $this->records->change($row, ['delivery_attempts' => 1, 'version' => $next]);
                $this->access->record('invitation', (string) $row->id, null, 'delivery_started', $next);

                return true;
            });
            if (! $claimed) {
                return;
            }
            // Recheck the claim immediately before the bounded send. A concurrent revocation
            // after this point may race the transport, but the link can no longer grant access.
            $delivery = DB::transaction(function () use ($id, $generation, $code): ?array {
                AccessMutationLock::acquire();
                $row = DB::table('portal_invitations')->where('id', $id)->lockForUpdate()->first();
                if (! $this->deliveryMatches($row, $generation, $code, 1) || $this->records->state($row, $this->settings->current(lock: true)) !== 'pending') {
                    return null;
                }
                $recipient = $this->records->emailAvailable() ? $this->deliveryRecipient($row) : null;
                if ($recipient === null) {
                    $this->records->deliveryStatus($row, 'failed');

                    return null;
                }

                return ['recipient' => $recipient, 'minutes' => max(1, (int) ceil(now()->diffInMinutes(CarbonImmutable::parse($row->expires_at))))];
            });
            if ($delivery === null) {
                return;
            }
            $url = app(VerificationLink::class)->publicOrigin().PortalUrl::path('/invitation').'#code='.$code;
            $delivery['recipient']->notifyNow(new PortalInvitation($url, $delivery['minutes']));
            DB::transaction(function () use ($id, $generation, $code): void {
                AccessMutationLock::acquire();
                $row = DB::table('portal_invitations')->where('id', $id)->lockForUpdate()->first();
                if ($this->deliveryMatches($row, $generation, $code, 1) && $this->records->state($row, $this->settings->current(lock: true)) === 'pending') {
                    $this->records->deliveryStatus($row, 'sent');
                }
            });
        } catch (Throwable) {
            // Queue failures do not serialize transport details or invitation secrets.
            $this->records->failDelivery($id, $generation);
        }
    }

    /** @phpstan-assert-if-true stdClass $row */
    private function deliveryMatches(?stdClass $row, int $generation, string $code, int $attempts): bool
    {
        return $row !== null && $row->delivery_method === 'email_link' && $row->state === 'pending' && $row->delivery_state === 'queued'
            && (int) $row->generation === $generation && (int) $row->delivery_attempts === $attempts && hash_equals($row->token_digest, $this->records->digest($code));
    }

    private function deliveryRecipient(stdClass $row): User|AnonymousNotifiable|null
    {
        try {
            if ($row->recipient_user_id === null) {
                $this->offers->reviewUnbound($row, lock: true, allowExisting: true);

                return Notification::route('mail', $row->recipient_email);
            }
            $recipient = User::query()->whereKey($row->recipient_user_id)->lockForUpdate()->first();
            if ($recipient === null) {
                return null;
            }
            $this->offers->reviewOffer($recipient, $row, lock: true);
        } catch (HttpExceptionInterface $error) {
            if ($error->getStatusCode() >= 500) {
                throw $error;
            }

            return null;
        }

        return $recipient;
    }

    public function failDelivery(string $id, int $generation): void
    {
        $this->records->failDelivery($id, $generation);
    }

    private function claim(Request $request, User $recipient, bool $lock = false): stdClass
    {
        $claim = $request->session()->get(self::CLAIM);
        abort_unless(is_array($claim) && is_string($claim['id'] ?? null) && is_int($claim['generation'] ?? null), 404);
        $query = DB::table('portal_invitations')->useWritePdo()->where('id', $claim['id'])->where('generation', $claim['generation'])
            ->where(fn (Builder $query) => $query->where('recipient_user_id', $recipient->getKey())
                ->orWhere(fn (Builder $unbound) => $unbound->whereNull('recipient_user_id')->where('recipient_kind', 'new_account')->where('recipient_email', Str::lower($recipient->email))));
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null && $this->offers->matchesRecipient($recipient, $row), 404);

        return $row;
    }

    private function pattern(string $search): string
    {
        return '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
    }
}
