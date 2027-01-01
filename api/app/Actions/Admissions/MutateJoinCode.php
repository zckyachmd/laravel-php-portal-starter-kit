<?php

namespace App\Actions\Admissions;

use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Access\JoinCodeEligibility;
use App\Services\Access\JoinCodeOfferAccess;
use App\Services\Access\JoinCodeRecord;
use App\Services\Settings\AccessSettings;
use App\Services\Teams\TeamMembershipService;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

final class MutateJoinCode
{
    public function __construct(
        private readonly AdmissionAccess $access,
        private readonly AccessSettings $settings,
        private readonly JoinCodeOfferAccess $offerAccess,
        private readonly TeamMembershipService $memberships,
        private readonly JoinCodeEligibility $eligibility,
        private readonly JoinCodeRecord $records,
    ) {}

    public function issue(Request $request, string $teamId, array $input): array
    {
        $rule = $this->eligibility->normalize($input['eligibility'], $input['join_limit']);
        $result = DB::transaction(function () use ($request, $teamId, $input, $rule): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->offerAccess->manager($request, $teamId, true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            abort_unless($policy['invitation_enabled'], 403);
            $role = $this->offerAccess->role($actor, $team, $input['role_id'], $workspace);
            abort_unless((int) $role->definition_version === $input['role_definition_version'], 409, 'The role changed. Reload its current definition.');
            $expires = $this->expires($input['expires_at']);
            $id = (string) Str::uuid7();
            $code = $this->newCode();
            DB::table('team_join_codes')->insert([
                'id' => $id, 'team_id' => $teamId, 'team_role_id' => $role->getKey(), 'issuer_user_id' => $actor->getKey(), 'issuer_workspace' => $workspace, 'issuer_revision' => $actor->access_revision,
                'role_definition_version' => $role->definition_version, 'invitation_epoch' => $policy['invitation_epoch'], 'name' => trim($input['name']), 'eligibility' => json_encode($rule, JSON_THROW_ON_ERROR),
                'token_digest' => $this->records->digest($code), 'generation' => 1, 'version' => 1, 'join_limit' => $input['join_limit'], 'used_count' => 0, 'expires_at' => $expires, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->memberships->recordChangeLocked($team, $actor, 'join_code.issued', $id, ['role_id' => (string) $role->getKey(), 'join_limit' => $input['join_limit']]);

            return ['join_code' => $this->records->present($this->row($teamId, $id), $policy, $actor, $team, $workspace), 'manual_code' => $code];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    public function rotate(Request $request, string $teamId, string $id, int $version): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $id, $version): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->offerAccess->manager($request, $teamId, true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->row($teamId, $id, true);
            $this->assertVersion($row, $version);
            abort_unless($this->records->state($row, $policy) === 'active', 409, 'The join code is no longer active.');
            $this->offerAccess->currentIssuer($row, $team, true);
            $role = $this->offerAccess->role($actor, $team, (string) $row->team_role_id, $workspace);
            abort_unless((int) $role->definition_version === (int) $row->role_definition_version, 409);
            $code = $this->newCode();
            $this->change($row, ['token_digest' => $this->records->digest($code), 'generation' => (int) $row->generation + 1, 'version' => $version + 1]);
            $this->memberships->recordChangeLocked($team, $actor, 'join_code.rotated', $id, ['remaining' => (int) $row->join_limit - (int) $row->used_count]);

            return ['join_code' => $this->records->present($this->row($teamId, $id), $policy, $actor, $team, $workspace), 'manual_code' => $code];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    public function revoke(Request $request, string $teamId, string $id, int $version, string $reason): array
    {
        $result = DB::transaction(function () use ($request, $teamId, $id, $version, $reason): array {
            AccessMutationLock::acquire();
            [$actor, $team, $workspace] = $this->offerAccess->manager($request, $teamId, true);
            $this->access->freshProof($request);
            $policy = $this->settings->current(lock: true);
            $row = $this->row($teamId, $id, true);
            $this->assertVersion($row, $version);
            abort_unless(in_array($this->records->state($row, $policy), ['active', 'invalidated'], true), 409);
            $this->change($row, ['revoked_at' => now(), 'revocation_reason' => $reason, 'version' => $version + 1]);
            $this->memberships->recordChangeLocked($team, $actor, 'join_code.revoked', $id, ['reason_recorded' => true]);

            return ['join_code' => $this->records->present($this->row($teamId, $id), $policy, $actor, $team, $workspace)];
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    private function row(string $teamId, string $id, bool $lock = false): stdClass
    {
        $query = $this->records->scope($teamId)->where('id', $id);

        return ($lock ? $query->lockForUpdate() : $query)->firstOrFail();
    }

    private function assertVersion(stdClass $row, int $version): void
    {
        abort_unless((int) $row->version === $version && $version < 9007199254740990 && (int) $row->generation < 9007199254740990, 409, 'The join code changed. Reload it.');
    }

    private function change(stdClass $row, array $values): void
    {
        abort_unless(DB::table('team_join_codes')->where('id', $row->id)->where('version', $row->version)->update([...$values, 'updated_at' => now()]) === 1, 409);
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

    private function newCode(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }
}
