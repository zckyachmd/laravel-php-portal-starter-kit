<?php

namespace App\Actions\Admissions;

use App\Enums\Realtime\InvalidationTopic;
use App\Models\User;
use App\Queries\Admissions\RegistrationDefaultAccessQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\RegistrationDefaultSelection;
use App\Services\Auth\PortalSession;
use App\Services\Realtime\Invalidation;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

final class UpdateRegistrationDefaultAccess
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly RegistrationDefaultSelection $selection,
        private readonly RegistrationDefaultAccessQuery $read,
        private readonly RuntimeSettings $runtime,
    ) {}

    public function execute(Request $request, User $actor, array $input): array
    {
        $current = DB::transaction(function () use ($request, $actor, $input): array {
            AccessMutationLock::acquire();
            $locked = User::query()->useWritePdo()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($this->portal->validCredentialSession($request, $locked), 403);
            Auth::guard('web')->setUser($locked);
            $this->selection->viewer($request);
            abort_unless($this->selection->canManage($locked), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
            $this->change($locked, $input['enabled'], $input['team_id'], $input['role_ids'], $input['version']);

            return $this->read->presentation($locked);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $current;
    }

    /** @param list<string> $ids */
    public function change(User $actor, bool $enabled, ?string $teamId, array $ids, int $version): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        abort_unless($this->selection->canManage($actor), 403);
        $policy = $this->selection->policy(lock: true);
        abort_unless($this->runtime->revision('authentication', true)['version'] === $version, 409, 'Policy changed. Reload current settings.');
        $team = $enabled ? $this->selection->team($teamId) : null;
        abort_unless($enabled || ($teamId === null && $ids === []), 422);
        $snapshot = $enabled ? $this->selection->snapshot($actor, $team, $ids) : [];
        $previous = $this->selection->decodeSnapshot($policy);
        $lifecycle = $this->selection->teamLifecycle($team);
        if ((bool) $policy->enabled === $enabled
            && (! $enabled || ((string) $policy->issuer_user_id === (string) $actor->getKey()
                && (int) $policy->issuer_revision === (int) $actor->access_revision
                && $policy->team_id === $team?->getKey()
                && (string) $policy->team_lifecycle_revision === (string) $lifecycle
                && $previous === $snapshot))) {
            return;
        }
        $generation = (int) $policy->generation + 1;
        abort_if($generation > RuntimeSettings::MAX_VERSION, 503);
        $next = $this->runtime->advance('authentication', $version);
        DB::table('registration_access_defaults')->where('id', 1)->where('generation', $policy->generation)->update([
            'enabled' => $enabled, 'generation' => $generation, 'issuer_user_id' => $enabled ? $actor->getKey() : null,
            'issuer_revision' => $enabled ? $actor->access_revision : null, 'team_id' => $team?->getKey(),
            'team_lifecycle_revision' => $lifecycle, 'role_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR), 'updated_at' => now(),
        ]);
        $this->runtime->audit($actor, 'authentication', $next,
            ['default_access_enabled' => (bool) $policy->enabled, 'default_access_generation' => (int) $policy->generation,
                'default_access_team_id' => $policy->team_id, 'default_access_role_ids' => array_column($previous, 'id'), 'default_access_role_count' => count($previous)],
            ['default_access_enabled' => $enabled, 'default_access_generation' => $generation,
                'default_access_team_id' => $team?->getKey(), 'default_access_role_ids' => array_column($snapshot, 'id'), 'default_access_role_count' => count($snapshot)]);
        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::AccessPolicy, $next);
        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::MfaPolicy, $next);
    }
}
