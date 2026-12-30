<?php

namespace App\Services\Access;

use App\Access\AdmissionAccess;
use App\Access\JoinCodeEligibility;
use App\Access\JoinCodeOfferAccess;
use App\Models\Team;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class JoinCodeRecord
{
    public function __construct(private readonly AdmissionAccess $access, private readonly JoinCodeOfferAccess $offerAccess, private readonly JoinCodeEligibility $eligibility) {}

    public function scope(string $teamId): Builder
    {
        return DB::table('portal_team_join_codes')->useWritePdo()->where('portal_team_join_codes.team_id', $teamId);
    }

    public function state(stdClass $row, array $policy): string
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
            $this->offerAccess->currentIssuer($row, $team);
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

    public function rules(stdClass $row): array
    {
        return $this->eligibility->normalize(json_decode($row->eligibility, true, 16, JSON_THROW_ON_ERROR), (int) $row->join_limit);
    }

    public function present(stdClass $row, array $policy, User $actor, Team $team, bool $workspace): array
    {
        $roleName = DB::table('team_roles')->useWritePdo()->where('team_id', $team->getKey())->where('id', $row->team_role_id)->value('name');
        $state = $row->effective_state ?? $this->state($row, $policy);
        $canRotate = false;
        if ($state === 'active') {
            try {
                $this->offerAccess->role($actor, $team, (string) $row->team_role_id, $workspace);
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

    public function time(mixed $value): string
    {
        return CarbonImmutable::parse($value)->utc()->toIso8601String();
    }

    public function digest(string $code): string
    {
        return hash('sha256', 'team-join-code:'.$code);
    }
}
