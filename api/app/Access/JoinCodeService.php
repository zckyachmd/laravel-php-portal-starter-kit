<?php

namespace App\Access;

use App\Actions\Admissions\MutateJoinCode;
use App\Auth\AccessSettings;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Queries\Admissions\JoinCodeRegistryQuery;
use App\Services\Access\JoinCodeRecord;
use App\Teams\TeamMembershipService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\ModelNotFoundException;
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
        private readonly JoinCodeOfferAccess $offerAccess,
        private readonly TeamMembershipService $memberships,
        private readonly AccessRequestService $requests,
        private readonly JoinCodeEligibility $eligibility,
        private readonly JoinCodeRegistryQuery $registry,
        private readonly JoinCodeRecord $records,
        private readonly MutateJoinCode $mutations,
    ) {}

    public function available(): bool
    {
        return $this->offerAccess->available();
    }

    public function listing(Request $request, string $teamId, array $filters): array
    {
        [$actor, $team, $workspace] = $this->offerAccess->manager($request, $teamId);
        $policy = $this->settings->current();
        $query = $this->registry->filtered($this->records->scope($teamId), $filters, $policy);
        $total = $query->getCountForPagination();
        $page = $query->paginate(30, page: min((int) ($filters['page'] ?? 1), max(1, (int) ceil($total / 30))), total: $total);

        return ['data' => array_map(fn (stdClass $row): array => $this->records->present($row, $policy, $actor, $team, $workspace), $page->items()), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $total, 'can_create' => $policy['invitation_enabled']];
    }

    public function roles(Request $request, string $teamId, string $search): array
    {
        [$actor, $team, $workspace] = $this->offerAccess->manager($request, $teamId);
        $query = TeamRole::query()->useWritePdo()->where('team_id', $teamId)->where('active', true);
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower(trim($search))).'%';
            $query->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern]);
        }
        $items = [];
        foreach ($query->orderBy('name')->orderBy('id')->limit(200)->get() as $role) {
            try {
                $offer = $this->offerAccess->role($actor, $team, (string) $role->getKey(), $workspace);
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
        return $this->mutations->issue($request, $teamId, $input);
    }

    public function rotate(Request $request, string $teamId, string $id, int $version): array
    {
        return $this->mutations->rotate($request, $teamId, $id, $version);
    }

    public function revoke(Request $request, string $teamId, string $id, int $version, string $reason): array
    {
        return $this->mutations->revoke($request, $teamId, $id, $version, $reason);
    }

    public function invalidateTeamLocked(Team $team): void
    {
        if ($this->available()) {
            $this->records->scope((string) $team->getKey())->whereNull('invalidated_at')->whereNull('revoked_at')->update(['invalidated_at' => now(), 'updated_at' => now()]);
        }
    }

    public function prepare(Request $request, string $code): void
    {
        $this->clear($request);
        if (! $this->available()) {
            return;
        }
        $policy = $this->settings->current();
        $row = DB::table('portal_team_join_codes')->useWritePdo()->where('token_digest', $this->records->digest($code))->first();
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
        abort_unless($this->records->state($row, $policy) === 'active', 404);
        [, $team, $role] = $this->reviewOffer($recipient, $row);

        return ['invitation' => ['id' => (string) $row->id, 'scope' => 'team', 'team_name' => $team->name, 'role_name' => $role->name, 'version' => (int) $row->version, 'expires_at' => $this->records->time($row->expires_at), 'kind' => 'join_code']];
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
            abort_unless($this->records->state($row, $policy) === 'active' && (int) $row->version === $version, 404);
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
            abort_unless($recipient->isActive() && $recipient->hasVerifiedEmail() && $this->eligibility->matches($this->records->rules($row), $recipient->email), 404);
            abort_if(DB::table('portal_team_join_redemptions')->useWritePdo()->where('join_code_id', $row->id)->where('user_id', $recipient->getKey())->exists(), 404);
            $team = $this->access->team((string) $row->team_id, lock: $lock);
            abort_unless($team instanceof Team && $team->active, 404);
            [$issuer, $role] = $this->offerAccess->currentIssuer($row, $team, $lock);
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
}
