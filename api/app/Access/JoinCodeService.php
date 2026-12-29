<?php

namespace App\Access;

use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Teams\TeamAccess;
use App\Teams\TeamMembershipService;
use App\Teams\TeamWorkspaceAccess;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class JoinCodeService
{
    private const CLAIM = 'portal.join_code_claim';

    public function __construct(
        private readonly AdmissionAccess $access,
        private readonly AccessSettings $settings,
        private readonly TeamAccess $teams,
        private readonly TeamMembershipService $memberships,
        private readonly AccessRequestService $requests,
        private readonly JoinCodeEligibility $eligibility,
    ) {}

    public function available(): bool
    {
        return $this->access->teamsEnabled() && DB::table('permissions')->useWritePdo()->where('name', TeamAccess::JOIN_CODES)->where('guard_name', 'web')->exists();
    }

    private function manager(Request $request, string $teamId, bool $lock = false): array
    {
        abort_unless($this->available(), 404);
        $actor = $this->access->actor($request, manager: true, lock: $lock);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        abort_unless($workspace || $this->teams->global($actor, TeamAccess::JOIN_CODES), 403);
        $team = $this->access->team($teamId, lock: $lock);
        abort_unless($team instanceof Team && $this->teams->canManageJoinCodes($actor, $team, $workspace), 403);

        return [$actor, $team, $workspace];
    }

    private function scope(string $teamId): Builder
    {
        return DB::table('portal_team_join_codes')->useWritePdo()->where('portal_team_join_codes.team_id', $teamId);
    }

    public function listing(Request $request, string $teamId, array $filters): array
    {
        [$actor, $team, $workspace] = $this->manager($request, $teamId);
        $policy = $this->settings->current();
        $query = $this->scope($teamId)->join('team_roles as offered_role', function ($join): void {
            $join->on('offered_role.team_id', '=', 'portal_team_join_codes.team_id')->on('offered_role.id', '=', 'portal_team_join_codes.team_role_id');
        })->join('users as issuer', 'issuer.id', '=', 'portal_team_join_codes.issuer_user_id')->select('portal_team_join_codes.*', 'offered_role.name as role_name');
        $eligibleIssuer = $this->eligibleIssuerQuery();
        $state = "CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at <= ? THEN 'expired' WHEN used_count >= join_limit THEN 'exhausted' WHEN invalidated_at IS NOT NULL OR invitation_epoch <> ? OR ? = 0 OR offered_role.active = ? OR offered_role.definition_version <> role_definition_version OR issuer.access_revision <> issuer_revision OR issuer.deactivated_at IS NOT NULL OR issuer.email_verified_at IS NULL OR NOT EXISTS ({$eligibleIssuer->toSql()}) THEN 'invalidated' ELSE 'active' END";
        $bindings = [now(), $policy['invitation_epoch'], (int) $policy['invitation_enabled'], false, ...$eligibleIssuer->getBindings()];
        $query->selectRaw($state.' AS effective_state', $bindings);
        if (($filters['state'] ?? 'all') !== 'all') {
            $query->whereRaw('('.$state.') = ?', [...$bindings, $filters['state']]);
        }
        $search = trim($filters['search'] ?? '');
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(portal_team_join_codes.name) LIKE ? ESCAPE '!'", [$pattern])->orWhereRaw("LOWER(offered_role.name) LIKE ? ESCAPE '!'", [$pattern]));
        }
        $direction = ($filters['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        if (($filters['sort'] ?? 'expires') === 'name') {
            $query->orderByRaw('LOWER(portal_team_join_codes.name) '.$direction);
        } else {
            $query->orderBy('portal_team_join_codes.expires_at', $direction);
        }
        $query->orderBy('portal_team_join_codes.id');
        $total = $query->getCountForPagination();
        $page = $query->paginate(30, page: min((int) ($filters['page'] ?? 1), max(1, (int) ceil($total / 30))), total: $total);

        return ['data' => array_map(fn (stdClass $row): array => $this->present($row, $policy, $actor, $team, $workspace), $page->items()), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $total, 'can_create' => $policy['invitation_enabled']];
    }

    /** The listing's provider-native status and the redemption gate use the same issuer eligibility and permission edges. */
    private function eligibleIssuerQuery(): Builder
    {
        $definitions = array_diff_key(PermissionCatalog::availableTeam(), ['team.join_codes.manage' => true]);
        $issuer = AppAdminInvariant::eligibleVerifiedAccounts()->selectRaw('1')->whereColumn('users.id', 'portal_team_join_codes.issuer_user_id');
        $issuer->whereNotExists(fn (Builder $q) => $q->selectRaw('1')->from('team_role_permissions as offered_permission')
            ->whereColumn('offered_permission.team_id', 'portal_team_join_codes.team_id')->whereColumn('offered_permission.team_role_id', 'portal_team_join_codes.team_role_id')->whereNotIn('offered_permission.permission_key', array_keys($definitions)));
        $issuer->where(function (Builder $query) use ($definitions): void {
            $query->where(function (Builder $global) use ($definitions): void {
                $global->where('portal_team_join_codes.issuer_workspace', false)->whereIn('users.id', AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, TeamAccess::VIEW, TeamAccess::JOIN_CODES])->select('users.id'));
                foreach ($definitions as $key => $definition) {
                    $global->where(fn (Builder $q) => $q->whereNotExists($this->offeredPermission($key))->orWhereIn('users.id', AppAdminInvariant::eligibleAccountsWithPermissions([$definition['delegate']])->select('users.id')));
                }
            })->orWhere(function (Builder $scoped) use ($definitions): void {
                $scoped->where('portal_team_join_codes.issuer_workspace', true)->whereExists($this->scopedIssuerPermission('team.join_codes.manage'));
                foreach (array_keys($definitions) as $key) {
                    if ($key !== 'team.members.view') {
                        $scoped->where(fn (Builder $q) => $q->whereNotExists($this->offeredPermission($key))->orWhereExists($this->scopedIssuerPermission($key)));
                    }
                }
            });
        });

        return $issuer;
    }

    private function offeredPermission(string $key): Builder
    {
        return DB::table('team_role_permissions as offered_permission')->selectRaw('1')
            ->whereColumn('offered_permission.team_id', 'portal_team_join_codes.team_id')->whereColumn('offered_permission.team_role_id', 'portal_team_join_codes.team_role_id')->where('offered_permission.permission_key', $key);
    }

    private function scopedIssuerPermission(string $key): Builder
    {
        return DB::table('team_memberships as issuer_membership')->selectRaw('1')
            ->join('team_role_assignments as issuer_assignment', function ($join): void {
                $join->on('issuer_assignment.team_id', '=', 'issuer_membership.team_id')->on('issuer_assignment.membership_id', '=', 'issuer_membership.id');
            })->join('team_roles as issuer_role', function ($join): void {
                $join->on('issuer_role.team_id', '=', 'issuer_assignment.team_id')->on('issuer_role.id', '=', 'issuer_assignment.team_role_id');
            })->join('team_role_permissions as issuer_permission', function ($join): void {
                $join->on('issuer_permission.team_id', '=', 'issuer_role.team_id')->on('issuer_permission.team_role_id', '=', 'issuer_role.id');
            })->whereColumn('issuer_membership.team_id', 'portal_team_join_codes.team_id')->whereColumn('issuer_membership.user_id', 'users.id')
            ->where('issuer_membership.active', true)->where('issuer_membership.team_admin', true)->where('issuer_role.active', true)->where('issuer_permission.permission_key', $key);
    }

    public function roles(Request $request, string $teamId, string $search): array
    {
        [$actor, $team, $workspace] = $this->manager($request, $teamId);
        $query = TeamRole::query()->useWritePdo()->where('team_id', $teamId)->where('active', true);
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower(trim($search))).'%';
            $query->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern]);
        }
        $items = [];
        foreach ($query->orderBy('name')->orderBy('id')->limit(200)->get() as $role) {
            try {
                $offer = $this->role($actor, $team, (string) $role->getKey(), $workspace);
                $items[] = ['id' => (string) $role->getKey(), 'name' => $offer->name, 'version' => (int) $offer->definition_version];
            } catch (ValidationException|ModelNotFoundException) {
                continue;
            } catch (HttpExceptionInterface $error) {
                if ($error->getStatusCode() >= 500) {
                    throw $error;
                }
            }
        }

        return ['items' => $items];
    }

    public function issue(Request $request, string $teamId, array $input): array
    {
        $rule = $this->eligibility->normalize($input['eligibility'], $input['join_limit']);
        $result = DB::transaction(function () use ($request, $teamId, $input, $rule): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->manager($request, $teamId, true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            abort_unless($policy['invitation_enabled'], 403);
            $role = $this->role($actor, $team, $input['role_id'], $workspace);
            abort_unless((int) $role->definition_version === $input['role_definition_version'], 409, 'The role changed. Reload its current definition.');
            $expires = $this->expires($input['expires_at']);
            $id = (string) Str::uuid7();
            $code = $this->newCode();
            DB::table('portal_team_join_codes')->insert([
                'id' => $id, 'team_id' => $teamId, 'team_role_id' => $role->getKey(), 'issuer_user_id' => $actor->getKey(), 'issuer_workspace' => $workspace, 'issuer_revision' => $actor->access_revision,
                'role_definition_version' => $role->definition_version, 'invitation_epoch' => $policy['invitation_epoch'], 'name' => trim($input['name']), 'eligibility' => json_encode($rule, JSON_THROW_ON_ERROR),
                'token_digest' => $this->digest($code), 'generation' => 1, 'version' => 1, 'join_limit' => $input['join_limit'], 'used_count' => 0, 'expires_at' => $expires, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->memberships->recordChangeLocked($team, $actor, 'join_code.issued', $id, ['role_id' => (string) $role->getKey(), 'join_limit' => $input['join_limit']]);

            return ['join_code' => $this->present($this->row($teamId, $id), $policy, $actor, $team, $workspace), 'manual_code' => $code];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    public function rotate(Request $request, string $teamId, string $id, int $version): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $id, $version): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->manager($request, $teamId, true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->row($teamId, $id, true);
            $this->assertVersion($row, $version);
            abort_unless($this->state($row, $policy) === 'active', 409, 'The join code is no longer active.');
            $this->currentIssuer($row, $team, true);
            $role = $this->role($actor, $team, (string) $row->team_role_id, $workspace);
            abort_unless((int) $role->definition_version === (int) $row->role_definition_version, 409);
            $code = $this->newCode();
            $this->change($row, ['token_digest' => $this->digest($code), 'generation' => (int) $row->generation + 1, 'version' => $version + 1]);
            $this->memberships->recordChangeLocked($team, $actor, 'join_code.rotated', $id, ['remaining' => (int) $row->join_limit - (int) $row->used_count]);

            return ['join_code' => $this->present($this->row($teamId, $id), $policy, $actor, $team, $workspace), 'manual_code' => $code];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    public function revoke(Request $request, string $teamId, string $id, int $version, string $reason): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $id, $version, $reason): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->manager($request, $teamId, true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->row($teamId, $id, true);
            $this->assertVersion($row, $version);
            abort_unless(in_array($this->state($row, $policy), ['active', 'invalidated'], true), 409);
            $this->change($row, ['revoked_at' => now(), 'revocation_reason' => $reason, 'version' => $version + 1]);
            $this->memberships->recordChangeLocked($team, $actor, 'join_code.revoked', $id, ['reason_recorded' => true]);

            return ['join_code' => $this->present($this->row($teamId, $id), $policy, $actor, $team, $workspace)];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    public function invalidateTeamLocked(Team $team): void
    {
        if ($this->available()) {
            $this->scope((string) $team->getKey())->whereNull('invalidated_at')->whereNull('revoked_at')->update(['invalidated_at' => now(), 'updated_at' => now()]);
        }
    }

    public function prepare(Request $request, string $code): void
    {
        $this->clear($request);
        if (! $this->available()) {
            return;
        }
        $policy = $this->settings->current();
        $row = DB::table('portal_team_join_codes')->useWritePdo()->where('token_digest', $this->digest($code))->first();
        if ($row !== null && $row->revoked_at === null && $row->invalidated_at === null && (int) $row->used_count < (int) $row->join_limit && CarbonImmutable::parse($row->expires_at)->isFuture() && $policy['invitation_enabled'] && (int) $row->invitation_epoch === $policy['invitation_epoch']) {
            $request->session()->put(self::CLAIM, ['id' => (string) $row->id, 'generation' => (int) $row->generation]);
        }
    }

    public function hasClaim(Request $request): bool
    {
        return $request->session()->has(self::CLAIM);
    }

    public function clear(Request $request): void
    {
        $request->session()->forget(self::CLAIM);
    }

    public function review(Request $request): array
    {
        abort_unless($this->available(), 404);
        $recipient = $this->access->actor($request);
        $row = $this->claim($request);
        $policy = $this->settings->current();
        abort_unless($this->state($row, $policy) === 'active', 404);
        [, $team, $role] = $this->reviewOffer($recipient, $row);

        return ['invitation' => ['id' => (string) $row->id, 'scope' => 'team', 'team_name' => $team->name, 'role_name' => $role->name, 'version' => (int) $row->version, 'expires_at' => $this->time($row->expires_at), 'kind' => 'join_code']];
    }

    public function decide(Request $request, int $version, bool $accept): void
    {
        abort_unless($this->available(), 404);
        if (! $accept) {
            $this->review($request);
            $this->clear($request);

            return;
        }
        DB::transaction(function () use ($request, $version): void {
            AccessMutationLock::acquire();
            $recipient = $this->access->actor($request, lock: true);
            $row = $this->claim($request, true);
            $already = DB::table('portal_team_join_redemptions')->where('join_code_id', $row->id)->where('user_id', $recipient->getKey())->first();
            if ($already !== null) {
                // A repeated delivery of the same decision cannot recreate, upgrade or consume a membership.
                abort_unless((int) $already->generation === (int) $row->generation && (int) $row->version === $version
                    && TeamMembership::query()->where('team_id', $row->team_id)->where('user_id', $recipient->getKey())->where('active', true)->exists(), 404);

                return;
            }
            $policy = $this->settings->current(lock: true);
            abort_unless($this->state($row, $policy) === 'active' && (int) $row->version === $version, 404);
            [$issuer, $team, $role] = $this->reviewOffer($recipient, $row, true);
            abort_unless(CarbonImmutable::parse($row->expires_at)->isFuture(), 404);
            $membership = $this->memberships->grantLocked($team, $recipient, [(string) $role->getKey()]);
            DB::table('portal_team_join_redemptions')->insert(['id' => (string) Str::uuid7(), 'join_code_id' => $row->id, 'user_id' => $recipient->getKey(), 'generation' => $row->generation, 'redeemed_at' => now()]);
            $changed = DB::table('portal_team_join_codes')->where('id', $row->id)->where('version', $version)->where('generation', $row->generation)->whereColumn('used_count', '<', 'join_limit')->increment('used_count', 1, ['updated_at' => now()]);
            abort_unless($changed === 1, 404);
            $this->memberships->recordChangeLocked($team, $recipient, 'join_code.redeemed', (string) $membership->getKey(), ['join_code_id' => (string) $row->id, 'role_id' => (string) $role->getKey(), 'issuer_user_id' => (string) $issuer->getKey()]);
            $this->requests->supersedeByDirectAssignmentLocked($recipient, $recipient->fresh(), $team);
            app(InvitationService::class)->supersedeByDirectAssignmentLocked($recipient, $recipient->fresh(), $team, [(string) $role->getKey()]);
        });
    }

    private function claim(Request $request, bool $lock = false): stdClass
    {
        $claim = $request->session()->get(self::CLAIM);
        abort_unless(is_array($claim) && is_string($claim['id'] ?? null) && is_int($claim['generation'] ?? null), 404);
        $query = DB::table('portal_team_join_codes')->useWritePdo()->where('id', $claim['id'])->where('generation', $claim['generation']);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null, 404);

        return $row;
    }

    private function reviewOffer(User $recipient, stdClass $row, bool $lock = false): array
    {
        try {
            abort_unless($recipient->isActive() && $recipient->hasVerifiedEmail() && $this->eligibility->matches($this->rules($row), $recipient->email), 404);
            abort_if(DB::table('portal_team_join_redemptions')->useWritePdo()->where('join_code_id', $row->id)->where('user_id', $recipient->getKey())->exists(), 404);
            $team = $this->access->team((string) $row->team_id, lock: $lock);
            abort_unless($team instanceof Team && $team->active, 404);
            [$issuer, $role] = $this->currentIssuer($row, $team, $lock);
            abort_if($issuer->is($recipient), 404);
            $this->access->eligible($recipient, $team, [], allowTeamOnly: true);

            return [$issuer, $team, $role];
        } catch (ValidationException|ModelNotFoundException) {
            abort(404, 'Invitation unavailable.');
        } catch (HttpExceptionInterface $error) {
            if ($error->getStatusCode() >= 500) {
                throw $error;
            }
            abort(404, 'Invitation unavailable.');
        }
    }

    private function currentIssuer(stdClass $row, Team $team, bool $lock = false): array
    {
        $query = User::query()->useWritePdo()->whereKey($row->issuer_user_id);
        $issuer = ($lock ? $query->lockForUpdate() : $query)->firstOrFail();
        $workspace = (bool) $row->issuer_workspace;
        abort_unless(AppAdminInvariant::eligibleVerifiedAccounts()->where('users.id', $issuer->getKey())->exists() && $issuer->isActive() && $issuer->hasVerifiedEmail() && (int) $issuer->access_revision === (int) $row->issuer_revision && $this->teams->canManageJoinCodes($issuer, $team, $workspace), 409);
        if ($workspace) {
            abort_unless(app(TeamWorkspaceAccess::class)->eligible($issuer, (string) $team->getKey()), 409);
        }
        $role = $this->role($issuer, $team, (string) $row->team_role_id, $workspace);
        abort_unless((int) $role->definition_version === (int) $row->role_definition_version, 409);

        return [$issuer, $role];
    }

    private function role(User $actor, Team $team, string $roleId, bool $workspace): TeamRole
    {
        $role = TeamRole::query()->useWritePdo()->where('team_id', $team->getKey())->whereKey($roleId)->where('active', true)->firstOrFail();
        $permissions = $this->memberships->rolePermissions($team, [$roleId]);
        abort_if(DB::table('team_role_permissions')->useWritePdo()->where('team_id', $team->getKey())->where('team_role_id', $roleId)->where('permission_key', 'team.join_codes.manage')->exists(), 403, 'Choose an ordinary membership role.');
        $this->teams->assertRoleGrant($actor, $team, $permissions, TeamAccess::JOIN_CODES, $workspace);
        abort_unless((int) $role->definition_version >= 1, 503);

        return $role;
    }

    private function row(string $teamId, string $id, bool $lock = false): stdClass
    {
        $query = $this->scope($teamId)->where('id', $id);

        return ($lock ? $query->lockForUpdate() : $query)->firstOrFail();
    }

    private function assertVersion(stdClass $row, int $version): void
    {
        abort_unless((int) $row->version === $version && $version < 9007199254740990 && (int) $row->generation < 9007199254740990, 409, 'The join code changed. Reload it.');
    }

    private function change(stdClass $row, array $values): void
    {
        abort_unless(DB::table('portal_team_join_codes')->where('id', $row->id)->where('version', $row->version)->update([...$values, 'updated_at' => now()]) === 1, 409);
    }

    private function expires(string $value): CarbonImmutable
    {
        $time = CarbonImmutable::createFromFormat('!Y-m-d\\TH:i:s\\Z', $value, 'UTC');
        $now = CarbonImmutable::now('UTC');
        if (! $time instanceof CarbonImmutable || $time->format('Y-m-d\\TH:i:s\\Z') !== $value || $time <= $now || $time > $now->addHours(168)) {
            throw ValidationException::withMessages(['expires_at' => ['Choose a future expiry within 7 days.']]);
        }

        return $time;
    }

    private function state(stdClass $row, array $policy): string
    {
        if ($row->revoked_at !== null) {
            return 'revoked';
        }
        if (CarbonImmutable::parse($row->expires_at)->lessThanOrEqualTo(now())) {
            return 'expired';
        }
        if ((int) $row->used_count >= (int) $row->join_limit) {
            return 'exhausted';
        }
        if ($row->invalidated_at !== null || ! $policy['invitation_enabled'] || (int) $row->invitation_epoch !== $policy['invitation_epoch']) {
            return 'invalidated';
        }
        $team = $this->access->team((string) $row->team_id);
        if (! $team instanceof Team || ! $team->active) {
            return 'invalidated';
        }
        try {
            $this->currentIssuer($row, $team);
        } catch (ModelNotFoundException|ValidationException) {
            return 'invalidated';
        } catch (HttpExceptionInterface $error) {
            if ($error->getStatusCode() >= 500) {
                throw $error;
            }

            return 'invalidated';
        }

        return 'active';
    }

    private function rules(stdClass $row): array
    {
        return $this->eligibility->normalize(json_decode($row->eligibility, true, 16, JSON_THROW_ON_ERROR), (int) $row->join_limit);
    }

    private function present(stdClass $row, array $policy, User $actor, Team $team, bool $workspace): array
    {
        $roleName = DB::table('team_roles')->useWritePdo()->where('team_id', $team->getKey())->where('id', $row->team_role_id)->value('name');
        $state = $row->effective_state ?? $this->state($row, $policy);
        $canRotate = false;
        if ($state === 'active') {
            try {
                $this->role($actor, $team, (string) $row->team_role_id, $workspace);
                $canRotate = true;
            } catch (ModelNotFoundException|ValidationException) {
                // The manager may revoke but cannot rotate an offer they could not issue.
            } catch (HttpExceptionInterface $error) {
                if ($error->getStatusCode() >= 500) {
                    throw $error;
                }
            }
        }

        return ['id' => (string) $row->id, 'name' => $row->name, 'team_id' => (string) $row->team_id, 'role_id' => (string) $row->team_role_id, 'role_name' => (string) $roleName, 'role_definition_version' => (int) $row->role_definition_version,
            'expires_at' => $this->time($row->expires_at), 'join_limit' => (int) $row->join_limit, 'used_count' => (int) $row->used_count, 'remaining' => max(0, (int) $row->join_limit - (int) $row->used_count), 'state' => $state, 'version' => (int) $row->version, 'eligibility' => $this->rules($row), 'can_rotate' => $canRotate, 'can_revoke' => in_array($state, ['active', 'invalidated'], true)];
    }

    private function time(mixed $value): string
    {
        return CarbonImmutable::parse($value)->utc()->toIso8601String();
    }

    private function newCode(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }

    private function digest(string $code): string
    {
        return hash('sha256', 'team-join-code:'.$code);
    }
}
