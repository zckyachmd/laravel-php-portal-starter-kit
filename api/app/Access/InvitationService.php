<?php

namespace App\Access;

use App\Auth\AccessSettings;
use App\Auth\AccountPreferences;
use App\Auth\PortalSession;
use App\Auth\PortalUrl;
use App\Auth\VerificationLink;
use App\Jobs\SendPortalInvitation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Notifications\PortalInvitation;
use App\Teams\TeamAccess;
use App\Teams\TeamWorkspaceAccess;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

final class InvitationService
{
    public const EXPORT_COLUMNS = ['recipient_name', 'recipient_email', 'role', 'delivery_method', 'delivery_state', 'state', 'expires_at'];

    private const EXPORT_MAX_ROWS = 2000;

    private const EXPORT_MAX_BYTES = 8388608;

    private const CLAIM = 'portal.invitation_claim';

    private const INTENT = 'portal.invitation_intent';

    public function __construct(private readonly AdmissionAccess $access, private readonly AccessSettings $settings, private readonly AccessRequestService $requests, private readonly JoinCodeService $joinCodes) {}

    public function available(): bool
    {
        return DB::table('permissions')->useWritePdo()->where('name', 'users.invitations.manage')->where('guard_name', 'web')->exists();
    }

    private function scope(?string $teamId): Builder
    {
        return DB::table('portal_invitations')->useWritePdo()->where('portal_invitations.scope', $teamId === null ? 'app' : 'team')->where('portal_invitations.team_id', $teamId);
    }

    private function manager(Request $request, ?string $teamId, bool $lock = false): array
    {
        abort_unless($this->available(), 404);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        $actor = $this->access->actor($request, manager: true, lock: $lock);
        $team = $this->access->team($teamId, lock: $lock);
        if ($team !== null && ! $team->active && ! $lock) {
            abort_unless(app(TeamAccess::class)->global($actor, TeamAccess::INVITATIONS), 403);
        } else {
            $this->access->authorizeManager($actor, $team, invitation: true, workspace: $workspace);
        }

        return [$actor, $team, $workspace];
    }

    public function emailAvailable(): bool
    {
        if (app()->environment('production') && config('queue.default') === 'sync') {
            return false;
        }
        $mailer = config('mail.default');
        $transport = is_string($mailer) ? config('mail.mailers.'.$mailer.'.transport') : null;

        // Only the bounded SMTP path is implemented and verified for invitation delivery.
        // Never route invitation secrets through log, log-failover or unbounded transports.
        $timeout = is_string($mailer) ? config('mail.mailers.'.$mailer.'.timeout') : null;
        $queue = config('queue.default');
        $retryAfter = is_string($queue) ? config('queue.connections.'.$queue.'.retry_after') : null;

        return $transport === 'smtp' && is_int($timeout) && $timeout >= 1 && $timeout <= 10
            && ($queue === 'sync' || (is_int($retryAfter) && $retryAfter > SendPortalInvitation::TIMEOUT));
    }

    public function listing(Request $request, ?string $teamId, array $filters): array
    {
        [$actor, $team, $workspace] = $this->manager($request, $teamId);
        $policy = $this->settings->current();
        $query = $this->filteredListing($teamId, $filters, $policy);
        $total = $query->getCountForPagination();
        $page = $query->paginate(30, page: min((int) ($filters['page'] ?? 1), max(1, (int) ceil($total / 30))), total: $total);

        return ['data' => array_map(fn (stdClass $row) => $this->present($row, $policy, $actor, $team, $workspace), $page->items()), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $total,
            'can_issue' => $policy['invitation_enabled'] && ($team === null || $team->active), 'can_issue_new_account' => $policy['invitation_enabled'] && ($team === null || $team->active) && $this->canProvision($actor, $workspace), 'email_available' => $this->emailAvailable()];
    }

    /** The same effective-state filter and manager boundary as the application listing. */
    public function pendingApplicationCount(Request $request): int
    {
        $this->manager($request, null);

        return $this->filteredListing(null, ['state' => 'pending'], $this->settings->current())->getCountForPagination();
    }

    private function filteredListing(?string $teamId, array $filters, array $policy): Builder
    {
        $query = $this->scope($teamId)->leftJoin('users as recipient', 'recipient.id', '=', 'portal_invitations.recipient_user_id')->select('portal_invitations.*');
        $expression = "CASE WHEN portal_invitations.state = 'pending' AND portal_invitations.expires_at <= ? THEN 'expired' WHEN portal_invitations.state = 'pending' AND (portal_invitations.invitation_epoch <> ? OR ? = 0) THEN 'invalidated' ELSE portal_invitations.state END";
        $stateArgs = [now(), $policy['invitation_epoch'], (int) $policy['invitation_enabled']];
        if (($filters['state'] ?? 'all') !== 'all') {
            $query->whereRaw('('.$expression.') = ?', [...$stateArgs, $filters['state']]);
        }
        $search = trim($filters['search'] ?? '');
        if ($search !== '') {
            $pattern = $this->pattern($search);
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(recipient.name) LIKE ? ESCAPE '!'", [$pattern])->orWhereRaw("LOWER(portal_invitations.recipient_email) LIKE ? ESCAPE '!'", [$pattern]));
        }
        $direction = ($filters['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        if (($filters['sort'] ?? 'expires') === 'recipient') {
            $query->orderByRaw('LOWER(COALESCE(recipient.name, portal_invitations.recipient_email)) '.$direction)->orderBy('portal_invitations.recipient_email', $direction);
        } else {
            $query->orderBy('portal_invitations.expires_at', $direction);
        }
        $query->orderBy('portal_invitations.id');

        return $query;
    }

    /** Export only the selected Users console scope; Team workspace grants do not confer export authority. */
    public function export(Request $request, ?string $teamId, array $filters, array $columns): string
    {
        return DB::transaction(function () use ($request, $teamId, $filters, $columns): string {
            AccessMutationLock::acquire();
            [$actor] = $this->manager($request, null, lock: true);
            abort_unless(in_array('users.export', app(PortalSession::class)->grantedCapabilities($actor), true), 403);
            if ($teamId !== null) {
                abort_unless(app(TeamAccess::class)->global($actor, TeamAccess::INVITATIONS), 403);
                $this->manager($request, $teamId);
            }
            $policy = $this->settings->current();
            $query = $this->filteredListing($teamId, $filters, $policy);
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
            $stream = fopen('php://memory', 'w+b');
            abort_unless(is_resource($stream), 503);
            try {
                $this->writeExportRow($stream, $columns);
                foreach ($rows as $row) {
                    $cells = [
                        'recipient_name' => (string) ($row->recipient_name ?? ''),
                        'recipient_email' => (string) $row->recipient_email,
                        'role' => (string) ($row->role ?? ''),
                        'delivery_method' => (string) $row->delivery_method,
                        'delivery_state' => (string) $row->delivery_state,
                        'state' => $this->state($row, $policy),
                        'expires_at' => CarbonImmutable::parse($row->expires_at, 'UTC')->setTimezone($timezone)->toIso8601String(),
                    ];
                    $this->writeExportRow($stream, array_map(fn (string $column): string => $this->safeExportCell($cells[$column]), $columns));
                }
                rewind($stream);
                $csv = stream_get_contents($stream);
                abort_unless(is_string($csv), 503);
            } finally {
                fclose($stream);
            }
            DB::table('user_directory_export_events')->insert([
                'id' => (string) Str::uuid7(), 'actor_user_id' => $actor->getKey(), 'event' => 'invitations.exported',
                'row_count' => $rows->count(), 'created_at' => now(),
            ]);

            return $csv;
        });
    }

    /** @param resource $stream @param list<string> $cells */
    private function writeExportRow($stream, array $cells): void
    {
        abort_unless(fputcsv($stream, $cells, ',', '"', '', "\r\n") !== false, 503);
        if (ftell($stream) > self::EXPORT_MAX_BYTES) {
            throw ValidationException::withMessages(['filters' => ['The export is too large. Narrow the filters.']]);
        }
    }

    private function safeExportCell(string $cell): string
    {
        $value = preg_replace('/[\x00-\x1F\x7F]/u', ' ', $cell) ?? '';

        return preg_match('/\A[\p{Z}\x{FEFF}]*[=+@-]/u', $value) === 1 ? "'".$value : $value;
    }

    public function recipients(Request $request, ?string $teamId, string $search): array
    {
        [$actor, $team, $workspace] = $this->manager($request, $teamId);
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
        if ($users->count() !== 1 || ! $this->recipientEligibleForLookup($users->first(), $team) || ($team === null && ! $this->appAccountAuthority($actor, $users->first()))) {
            return ['items' => []];
        }
        $user = $users->first();

        return ['items' => [['id' => (string) $user->getKey(), 'name' => $user->name, 'email' => $user->email]]];
    }

    private function recipientEligibleForLookup(User $recipient, ?Team $team): bool
    {
        return $team === null || ($team->active && AppAdminInvariant::eligibleVerifiedAccounts()->where('users.id', $recipient->getKey())->exists()
            && ! TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $recipient->getKey())->where('active', true)->exists());
    }

    private function appAccountAuthority(User $actor, User $target): bool
    {
        if (array_diff($target->getAllPermissions()->pluck('name')->all(), $actor->getAllPermissions()->pluck('name')->all()) !== []) {
            return false;
        }
        $protected = fn (User $account) => DB::table('model_has_roles as assignment')->useWritePdo()->join('app_role_definitions as definition', 'definition.role_id', '=', 'assignment.role_id')
            ->where('assignment.model_id', $account->getKey())->where('assignment.model_type', User::class)->whereNotNull('definition.system_kind')->whereNull('definition.archived_at')->exists();

        return ! $protected($target) || $protected($actor);
    }

    public function eligibleRoles(Request $request, ?string $teamId, array $input, string $search): array
    {
        [$actor, $team, $workspace] = $this->manager($request, $teamId);
        $new = ($input['recipient_kind'] ?? 'registered') === 'new_account';
        $recipient = $new ? null : $this->recipient($input['recipient_id']);
        if ($recipient === null) {
            $this->assertProvision($actor, $workspace, Str::lower($input['recipient_email']));
        } else {
            abort_if($actor->is($recipient) || ! $recipient->isActive() || ! $recipient->hasVerifiedEmail() || ! $this->recipientEligibleForLookup($recipient, $team) || ($team === null && ! $this->appAccountAuthority($actor, $recipient)), 409, 'The account is not eligible.');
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
                    $this->assertNewRole($team, $role['permissions']);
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

    private function recipient(string $id, bool $lock = false): User
    {
        abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/', $id) === 1 && (string) (int) $id === $id, 404);
        $query = User::query()->whereKey((int) $id);

        return ($lock ? $query->lockForUpdate() : $query->useWritePdo())->firstOrFail();
    }

    public function issue(Request $request, ?string $teamId, array $input): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $input): array {
            AccessMutationLock::acquire();
            [$issuer, $team, $workspace] = $this->manager($request, $teamId, lock: true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            abort_unless($policy['invitation_enabled'], 409, 'Invitations are unavailable.');
            if ($input['delivery_method'] === 'email_link') {
                abort_unless($this->emailAvailable(), 503, 'Email invitation delivery is unavailable.');
            }
            $new = ($input['recipient_kind'] ?? 'registered') === 'new_account';
            $recipient = $new ? null : $this->recipient($input['recipient_id'], lock: true);
            $email = $recipient === null ? Str::lower($input['recipient_email']) : $recipient->email;
            if ($recipient === null) {
                $this->assertProvision($issuer, $workspace, $email);
            } else {
                abort_if($issuer->is($recipient) || ($team === null && ! $this->appAccountAuthority($issuer, $recipient)), 403);
                abort_unless($this->recipientEligibleForLookup($recipient, $team), 409, 'The account is not eligible.');
            }
            $role = $this->access->role($issuer, $team, $input['role_id'], invitation: true, workspace: $workspace);
            abort_unless($role['version'] === $input['role_definition_version'], 409, 'The role changed. Reload its current definition.');
            if ($recipient === null) {
                $this->assertNewRole($team, $role['permissions']);
            } else {
                $this->access->eligible($recipient, $team, $role['permissions'], $input['role_id'], allowTeamOnly: $team !== null);
            }
            abort_if($this->scope($teamId)->where(fn (Builder $q) => $q->whereRaw('LOWER(recipient_email) = ?', [Str::lower($email)])->when($recipient !== null, fn (Builder $q) => $q->orWhere('recipient_user_id', $recipient?->getKey())))->where('state', 'pending')->where('invitation_epoch', $policy['invitation_epoch'])->where('expires_at', '>', now())->exists(), 409, 'An invitation is already pending for this account and scope.');
            $id = (string) Str::uuid7();
            $code = $this->newCode();
            $method = $input['delivery_method'];
            DB::table('portal_invitations')->insert([
                'id' => $id, 'scope' => $teamId === null ? 'app' : 'team', 'team_id' => $teamId,
                ...($team !== null ? ['issuer_workspace' => $workspace] : []),
                'app_role_id' => $teamId === null ? $input['role_id'] : null, 'team_role_id' => $teamId === null ? null : $input['role_id'],
                'issuer_user_id' => $issuer->getKey(), 'recipient_user_id' => $recipient?->getKey(), 'recipient_email' => $email, 'recipient_kind' => $new ? 'new_account' : 'registered',
                'token_digest' => $this->digest($code), 'state' => 'pending', 'delivery_method' => $method, 'delivery_state' => $method === 'manual_code' ? 'not_sent' : 'queued',
                'invitation_epoch' => $policy['invitation_epoch'], 'version' => 1, 'generation' => 1, 'role_version' => $role['version'],
                'expires_at' => now()->addHours($input['expires_in_hours']), 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->access->record('invitation', $id, $issuer, $workspace ? 'issued_workspace' : 'issued', 1);

            return ['id' => $id, 'code' => $code, 'method' => $method, 'generation' => 1];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $this->receipt($result);
    }

    public function rotate(Request $request, ?string $teamId, string $id, int $version, int $hours): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $id, $version, $hours): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->manager($request, $teamId, lock: true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->scope($teamId)->where('id', $id)->lockForUpdate()->firstOrFail();
            $this->assertPending($row, $version, $policy);
            abort_if($row->delivery_method === 'email_link' && ! $this->emailAvailable(), 503, 'Email invitation delivery is unavailable.');
            if ($row->recipient_user_id === null) {
                $this->assertCurrentUnboundOffer($actor, $team, $row, $workspace);
            } else {
                $recipient = User::query()->whereKey($row->recipient_user_id)->lockForUpdate()->firstOrFail();
                $this->assertOffer($actor, $recipient, $team, $row, $workspace);
            }
            $code = $this->newCode();
            $generation = (int) $row->generation + 1;
            abort_if($generation >= 9007199254740990, 409, 'Invitation revision unavailable.');
            $next = (int) $row->version + 1;
            $this->change($row, ['issuer_user_id' => $actor->getKey(), ...($team !== null ? ['issuer_workspace' => $workspace] : []), 'token_digest' => $this->digest($code), 'generation' => $generation, 'version' => $next,
                'delivery_state' => $row->delivery_method === 'manual_code' ? 'not_sent' : 'queued', 'delivery_attempts' => 0, 'sent_at' => null, 'expires_at' => now()->addHours($hours)]);
            $this->access->record('invitation', $id, $actor, $workspace ? 'rotated_workspace' : 'rotated', $next);

            return ['id' => $id, 'code' => $code, 'method' => $row->delivery_method, 'generation' => $generation];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $this->receipt($result);
    }

    public function revoke(Request $request, ?string $teamId, string $id, int $version, string $reason): array
    {
        DB::transaction(function () use ($request, $teamId, $id, $version, $reason): void {
            AccessMutationLock::acquire();
            [$actor] = $this->manager($request, $teamId, lock: true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->scope($teamId)->where('id', $id)->lockForUpdate()->firstOrFail();
            $this->assertPending($row, $version, $policy);
            $this->resolve($row, $actor, 'revoked', $reason);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return ['invitation' => $this->present($this->read($id), $this->settings->current())];
    }

    /** Close only equivalent offers after an explicit direct assignment in the same transaction. */
    public function supersedeByDirectAssignmentLocked(User $actor, User $recipient, ?Team $team, array $roleIds): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Invitation reconciliation requires a transaction.');
        if ($roleIds === [] || ! $this->available()) {
            return;
        }
        $rows = $this->scope($team === null ? null : (string) $team->getKey())->where('recipient_user_id', $recipient->getKey())->where('state', 'pending')
            ->whereIn($team === null ? 'app_role_id' : 'team_role_id', $roleIds)->lockForUpdate()->get();
        $policy = $this->settings->current(lock: true);
        foreach ($rows as $row) {
            if ($this->state($row, $policy) === 'pending') {
                $this->resolve($row, $actor, 'superseded');
            }
        }
    }

    public function invalidateTeamLocked(User $actor, Team $team): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Invitation reconciliation requires a transaction.');
        if (! $this->available()) {
            return;
        }
        foreach ($this->scope((string) $team->getKey())->where('state', 'pending')->lockForUpdate()->get() as $row) {
            $this->resolve($row, $actor, 'invalidated');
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
        $row = DB::table('portal_invitations')->useWritePdo()->where('token_digest', $this->digest($code))->first(['id', 'generation', 'state', 'expires_at', 'invitation_epoch']);
        if ($row !== null && $this->state($row, $policy) === 'pending') {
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
                && $this->state($row, $policy) === 'pending' && hash_equals($row->recipient_email, (string) $request->input('email')), 404, 'Invitation unavailable.');
            $this->reviewUnbound($row, lock: true);
            abort_if((int) $row->version >= 9007199254740990, 404, 'Invitation unavailable.');

            $response = $registration($request);
            $recipient = $portal->user();
            abort_unless($recipient !== null && $recipient->isActive() && ! $recipient->hasVerifiedEmail()
                && hash_equals($row->recipient_email, $recipient->email), 404, 'Invitation unavailable.');
            $version = (int) $row->version + 1;
            $this->change($row, ['recipient_user_id' => $recipient->getKey(), 'version' => $version]);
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
        abort_unless($this->state($row, $policy) === 'pending', 404);
        $this->reviewOffer($recipient, $row);

        return ['invitation' => ['id' => (string) $row->id, 'scope' => $row->scope, 'team_name' => $this->teamName($row), 'role_name' => $this->roleName($row), 'version' => (int) $row->version, 'expires_at' => $this->time($row->expires_at), 'kind' => 'personal']];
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
            abort_unless($this->state($row, $policy) === 'pending', 404);
            $this->assertPending($row, $version, $policy);
            [$issuer, $team] = $this->reviewOffer($recipient, $row, lock: true);
            if ($accept) {
                $this->access->grantLocked($issuer, $recipient, $team, $this->roleId($row), 'invitation_accepted');
                $this->requests->supersedeByDirectAssignmentLocked($issuer, $recipient->fresh(), $team);
            }
            $this->resolve($row, $recipient, $accept ? 'accepted' : 'declined', bind: $row->recipient_user_id === null ? $recipient : null);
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
                if ($this->state($row, $policy) !== 'pending') {
                    return false;
                }
                if (! $this->emailAvailable() || $this->deliveryRecipient($row) === null) {
                    $this->deliveryStatus($row, 'failed');

                    return false;
                }
                $next = (int) $row->version + 1;
                $this->change($row, ['delivery_attempts' => 1, 'version' => $next]);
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
                if (! $this->deliveryMatches($row, $generation, $code, 1) || $this->state($row, $this->settings->current(lock: true)) !== 'pending') {
                    return null;
                }
                $recipient = $this->emailAvailable() ? $this->deliveryRecipient($row) : null;
                if ($recipient === null) {
                    $this->deliveryStatus($row, 'failed');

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
                if ($this->deliveryMatches($row, $generation, $code, 1) && $this->state($row, $this->settings->current(lock: true)) === 'pending') {
                    $this->deliveryStatus($row, 'sent');
                }
            });
        } catch (Throwable) {
            // Queue failures do not serialize transport details or invitation secrets.
            $this->failDelivery($id, $generation);
        }
    }

    /** @phpstan-assert-if-true stdClass $row */
    private function deliveryMatches(?stdClass $row, int $generation, string $code, int $attempts): bool
    {
        return $row !== null && $row->delivery_method === 'email_link' && $row->state === 'pending' && $row->delivery_state === 'queued'
            && (int) $row->generation === $generation && (int) $row->delivery_attempts === $attempts && hash_equals($row->token_digest, $this->digest($code));
    }

    private function deliveryRecipient(stdClass $row): User|AnonymousNotifiable|null
    {
        try {
            if ($row->recipient_user_id === null) {
                $this->reviewUnbound($row, lock: true, allowExisting: true);

                return Notification::route('mail', $row->recipient_email);
            }
            $recipient = User::query()->whereKey($row->recipient_user_id)->lockForUpdate()->first();
            if ($recipient === null) {
                return null;
            }
            $this->reviewOffer($recipient, $row, lock: true);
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
        try {
            DB::transaction(function () use ($id, $generation): void {
                AccessMutationLock::acquire();
                $row = DB::table('portal_invitations')->where('id', $id)->lockForUpdate()->first();
                if ($row !== null && $row->state === 'pending' && $row->delivery_state === 'queued' && (int) $row->generation === $generation && $this->state($row, $this->settings->current(lock: true)) === 'pending') {
                    $this->deliveryStatus($row, 'failed');
                }
            });
        } catch (Throwable) {
            throw new RuntimeException('Invitation delivery processing failed.');
        }
    }

    private function deliveryStatus(stdClass $row, string $state): void
    {
        $next = (int) $row->version + 1;
        $this->change($row, ['delivery_state' => $state, 'delivery_attempts' => max(1, (int) $row->delivery_attempts), 'sent_at' => $state === 'sent' ? now() : null, 'version' => $next]);
        $this->access->record('invitation', (string) $row->id, null, 'delivery_'.$state, $next);
    }

    private function receipt(array $result): array
    {
        if ($result['method'] === 'email_link') {
            try {
                Bus::dispatch(new SendPortalInvitation($result['id'], $result['generation'], $result['code']));
            } catch (Throwable) {
                $this->failDelivery($result['id'], $result['generation']);
            }
        }

        $row = $this->read($result['id']);
        $actor = User::query()->useWritePdo()->whereKey($row->issuer_user_id)->firstOrFail();
        $team = $this->access->team($row->team_id === null ? null : (string) $row->team_id);

        return ['invitation' => $this->present($row, $this->settings->current(), $actor, $team, (bool) ($row->issuer_workspace ?? false)), 'manual_code' => $result['method'] === 'manual_code' ? $result['code'] : null];
    }

    private function claim(Request $request, User $recipient, bool $lock = false): stdClass
    {
        $claim = $request->session()->get(self::CLAIM);
        abort_unless(is_array($claim) && is_string($claim['id'] ?? null) && is_int($claim['generation'] ?? null), 404);
        $query = DB::table('portal_invitations')->useWritePdo()->where('id', $claim['id'])->where('generation', $claim['generation'])
            ->where(fn (Builder $query) => $query->where('recipient_user_id', $recipient->getKey())
                ->orWhere(fn (Builder $unbound) => $unbound->whereNull('recipient_user_id')->where('recipient_kind', 'new_account')->where('recipient_email', Str::lower($recipient->email))));
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null && $this->matchesRecipient($recipient, $row), 404);

        return $row;
    }

    private function canProvision(User $issuer, bool $workspace): bool
    {
        $capabilities = app(PortalSession::class)->grantedCapabilities($issuer);

        return ! $workspace && $this->access->hasEntry($issuer)
            && in_array('users.invitations.manage', $capabilities, true)
            && in_array('users.invitations.provision', $capabilities, true)
            && in_array('users.view', $capabilities, true);
    }

    private function assertProvision(User $issuer, bool $workspace, string $email): void
    {
        abort_unless($this->canProvision($issuer, $workspace), 403);
        abort_if(User::query()->useWritePdo()->whereRaw('LOWER(email) = ?', [$email])->exists(), 409, 'The intended address is unavailable for new-account invitation.');
    }

    /** @param list<string> $permissions */
    private function assertNewRole(?Team $team, array $permissions): void
    {
        abort_unless($team === null ? in_array(PortalSession::ENTRY_PERMISSION, $permissions, true) : $team->active, 409, 'Choose an eligible onboarding role.');
    }

    private function assertUnboundOffer(User $issuer, ?Team $team, stdClass $row, bool $workspace): void
    {
        abort_unless($row->recipient_kind === 'new_account' && $row->recipient_user_id === null, 409);
        $this->assertProvision($issuer, $workspace, $row->recipient_email);
        $role = $this->access->role($issuer, $team, $this->roleId($row), invitation: true, workspace: $workspace);
        abort_unless($role['version'] === (int) $row->role_version, 409, 'The role changed. Issue a new invitation.');
        $this->assertNewRole($team, $role['permissions']);
    }

    private function uniqueNormalizedEmail(User $user, string $email): bool
    {
        $matches = User::query()->useWritePdo()->whereRaw('LOWER(email) = ?', [$email])->limit(2)->pluck('id');

        return $matches->count() === 1 && (string) $matches->first() === (string) $user->getKey();
    }

    private function matchesRecipient(User $recipient, stdClass $row): bool
    {
        if ($row->recipient_user_id !== null) {
            return (string) $row->recipient_user_id === (string) $recipient->getKey() && hash_equals($row->recipient_email, $recipient->email);
        }

        return $row->recipient_kind === 'new_account' && $recipient->isActive() && $recipient->hasVerifiedEmail()
            && hash_equals($row->recipient_email, Str::lower($recipient->email))
            && $this->uniqueNormalizedEmail($recipient, $row->recipient_email);
    }

    /**
     * A new-account invite may still target an account independently created
     * after issuance. Only an exact, unique, active verified address qualifies;
     * the offer remains unbound until an authenticated decision transaction.
     */
    private function assertCurrentUnboundOffer(User $issuer, ?Team $team, stdClass $row, bool $workspace): void
    {
        abort_unless($row->recipient_kind === 'new_account' && $row->recipient_user_id === null, 409);
        $matches = User::query()->useWritePdo()->whereRaw('LOWER(email) = ?', [$row->recipient_email])->limit(2)->get();
        if ($matches->isEmpty()) {
            $this->assertUnboundOffer($issuer, $team, $row, $workspace);

            return;
        }
        abort_unless($matches->count() === 1, 409);
        $recipient = $matches->firstOrFail();
        $this->assertOffer($issuer, $recipient, $team, $row, $workspace);
    }

    private function reviewUnbound(stdClass $row, bool $lock = false, bool $allowExisting = false): void
    {
        try {
            $query = User::query()->whereKey($row->issuer_user_id);
            $issuer = ($lock ? $query->lockForUpdate() : $query->useWritePdo())->firstOrFail();
            $team = $this->access->team($row->team_id === null ? null : (string) $row->team_id, lock: $lock);
            $workspace = (bool) ($row->issuer_workspace ?? false);
            $this->access->authorizeManager($issuer, $team, invitation: true, workspace: $workspace);
            if ($allowExisting) {
                $this->assertCurrentUnboundOffer($issuer, $team, $row, $workspace);
            } else {
                $this->assertUnboundOffer($issuer, $team, $row, $workspace);
            }
        } catch (HttpExceptionInterface $error) {
            if ($error->getStatusCode() >= 500) {
                throw $error;
            }
            abort(404, 'Invitation unavailable.');
        } catch (ValidationException|ModelNotFoundException) {
            abort(404, 'Invitation unavailable.');
        }
    }

    private function reviewOffer(User $recipient, stdClass $row, bool $lock = false): array
    {
        try {
            abort_unless($recipient->isActive() && $recipient->hasVerifiedEmail() && $this->matchesRecipient($recipient, $row), 404);
            $query = User::query()->whereKey($row->issuer_user_id);
            $issuer = ($lock ? $query->lockForUpdate() : $query->useWritePdo())->firstOrFail();
            $team = $this->access->team($row->team_id === null ? null : (string) $row->team_id, lock: $lock);
            $workspace = (bool) ($row->issuer_workspace ?? false);
            $this->access->authorizeManager($issuer, $team, invitation: true, workspace: $workspace);
            $this->assertOffer($issuer, $recipient, $team, $row, $workspace);

            return [$issuer, $team];
        } catch (HttpExceptionInterface $error) {
            if ($error->getStatusCode() >= 500) {
                throw $error;
            }
            abort(404, 'Invitation unavailable.');
        } catch (ValidationException|ModelNotFoundException) {
            abort(404, 'Invitation unavailable.');
        }
    }

    private function assertOffer(User $issuer, User $recipient, ?Team $team, stdClass $row, bool $workspace): void
    {
        abort_if($row->recipient_kind === 'new_account' && ! $this->canProvision($issuer, $workspace), 403);
        abort_if($issuer->is($recipient) || ($team === null && ! $this->appAccountAuthority($issuer, $recipient)), 403);
        abort_unless($this->matchesRecipient($recipient, $row) && $this->recipientEligibleForLookup($recipient, $team), 409);
        $role = $this->access->role($issuer, $team, $this->roleId($row), invitation: true, workspace: $workspace);
        abort_unless($role['version'] === (int) $row->role_version, 409, 'The role changed. Issue a new invitation.');
        $this->access->eligible($recipient, $team, $role['permissions'], $this->roleId($row), allowTeamOnly: $team !== null);
    }

    private function resolve(stdClass $row, User $actor, string $state, ?string $reason = null, ?User $bind = null): void
    {
        abort_if($bind !== null && ($row->recipient_user_id !== null || ! $this->matchesRecipient($bind, $row)), 409);
        $version = (int) $row->version + 1;
        $this->change($row, ['state' => $state, 'version' => $version, 'resolution_reason' => $reason, 'accepted_at' => $state === 'accepted' ? now() : null, 'resolved_at' => now(), ...($bind === null ? [] : ['recipient_user_id' => $bind->getKey()])]);
        $this->access->record('invitation', (string) $row->id, $actor, $state, $version);
    }

    private function change(stdClass $row, array $attributes): void
    {
        abort_if((int) $row->version >= 9007199254740990, 409, 'Invitation revision unavailable.');
        $changed = DB::table('portal_invitations')->where('id', $row->id)->where('state', 'pending')->where('version', $row->version)->update([...$attributes, 'updated_at' => now()]);
        abort_unless($changed === 1, 409, 'The invitation changed. Reload it.');
    }

    private function assertPending(stdClass $row, int $version, array $policy): void
    {
        abort_unless($this->state($row, $policy) === 'pending' && (int) $row->version === $version && $version < 9007199254740990, 409, 'The invitation changed. Reload it.');
    }

    private function state(stdClass $row, array $policy): string
    {
        if ($row->state !== 'pending') {
            return (string) $row->state;
        }
        if (CarbonImmutable::parse($row->expires_at)->lessThanOrEqualTo(now())) {
            return 'expired';
        }

        return $policy['invitation_enabled'] && (int) $row->invitation_epoch === $policy['invitation_epoch'] ? 'pending' : 'invalidated';
    }

    private function read(string $id): stdClass
    {
        return DB::table('portal_invitations')->useWritePdo()->where('id', $id)->firstOrFail();
    }

    private function present(stdClass $row, array $policy, ?User $actor = null, ?Team $team = null, bool $workspace = false): array
    {
        $recipient = $row->recipient_user_id === null ? null : User::query()->useWritePdo()->whereKey($row->recipient_user_id)->firstOrFail(['id', 'name', 'email', 'email_verified_at', 'deactivated_at']);
        $state = $this->state($row, $policy);
        $canRotate = false;
        if ($state === 'pending' && $actor !== null && ($row->delivery_method === 'manual_code' || $this->emailAvailable())) {
            try {
                $this->access->authorizeManager($actor, $team, invitation: true, workspace: $workspace);
                if ($recipient === null) {
                    $this->assertCurrentUnboundOffer($actor, $team, $row, $workspace);
                } else {
                    $this->assertOffer($actor, $recipient, $team, $row, $workspace);
                }
                $canRotate = true;
            } catch (HttpExceptionInterface $error) {
                if ($error->getStatusCode() >= 500) {
                    throw $error;
                }
            } catch (ValidationException|ModelNotFoundException) {
                // A stale offer remains visible and revocable, but cannot be renewed.
            }
        }

        return ['id' => (string) $row->id, 'scope' => $row->scope, 'team_id' => $row->team_id === null ? null : (string) $row->team_id, 'team_name' => $this->teamName($row),
            'recipient_kind' => $row->recipient_kind, 'recipient_id' => $row->recipient_user_id === null ? null : (string) $row->recipient_user_id, 'recipient_name' => $recipient?->name, 'recipient_email' => $row->recipient_email,
            'role_id' => $this->roleId($row), 'role_name' => $this->roleName($row), 'state' => $state, 'delivery_method' => $row->delivery_method, 'delivery_state' => $row->delivery_state,
            'version' => (int) $row->version, 'created_at' => $this->time($row->created_at), 'expires_at' => $this->time($row->expires_at), 'sent_at' => $row->sent_at === null ? null : $this->time($row->sent_at),
            'can_revoke' => $state === 'pending', 'can_rotate' => $canRotate];
    }

    private function teamName(stdClass $row): ?string
    {
        return $row->team_id === null ? null : DB::table('teams')->where('id', $row->team_id)->value('name');
    }

    private function roleId(stdClass $row): string
    {
        return (string) ($row->scope === 'app' ? $row->app_role_id : $row->team_role_id);
    }

    private function roleName(stdClass $row): string
    {
        return (string) ($row->scope === 'app' ? DB::table('roles')->where('id', $this->roleId($row))->value('name') : DB::table('team_roles')->where('team_id', $row->team_id)->where('id', $this->roleId($row))->value('name'));
    }

    private function time(mixed $value): string
    {
        return CarbonImmutable::parse($value)->utc()->toIso8601String();
    }

    private function pattern(string $search): string
    {
        return '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
    }

    private function newCode(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }

    private function digest(string $code): string
    {
        return hash('sha256', $code);
    }
}
