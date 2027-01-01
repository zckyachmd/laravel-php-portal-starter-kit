<?php

namespace App\Services\Access;

use App\Models\User;
use App\Services\Auth\MfaPolicyRules;
use App\Services\Settings\AccessSettings;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Current account registration intents; callers retain admission and transaction authority. */
final class RegistrationDefaultIntent
{
    public function __construct(
        private readonly RegistrationDefaultSelection $selection,
        private readonly MfaPolicyRules $mfa,
    ) {}

    /** Only called from the successful public-registration transaction. */
    public function stamp(User $user, int $authVersion): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        $policy = $this->selection->policy(lock: true);
        if (! (bool) $policy->enabled) {
            return;
        }
        $id = (string) Str::uuid7();
        $valid = $this->selection->validSelection($policy) !== null;
        // A stale policy is audited once even when the registration itself can
        // still proceed. No future recipient can revive this intent.
        abort_unless($policy->issuer_user_id !== null && $policy->issuer_revision !== null, 503);
        DB::table('registration_access_intents')->insert([
            'id' => $id, 'user_id' => $user->getKey(), 'recipient_access_revision' => (int) $user->fresh()->access_revision, 'generation' => $policy->generation, 'auth_version' => $authVersion,
            'issuer_user_id' => $policy->issuer_user_id, 'issuer_revision' => $policy->issuer_revision, 'team_id' => $policy->team_id,
            'team_lifecycle_revision' => $policy->team_lifecycle_revision, 'role_snapshot' => $policy->role_snapshot,
            'state' => $valid ? 'pending' : 'skipped', 'resolution' => $valid ? null : 'stale_policy',
            'resolved_at' => $valid ? null : now(), 'expires_at' => now()->addDays(7), 'created_at' => now(), 'updated_at' => now(),
        ]);
        if (! $valid) {
            app(AdmissionAccess::class)->record('default_access', $id, null, 'skipped_stale_policy', 1);
        }
    }

    public function pending(User $user): bool
    {
        return DB::table('registration_access_intents')->useWritePdo()->where('user_id', $user->getKey())->where('state', 'pending')->exists();
    }

    public function pendingIntent(User $user, bool $lock = false): ?stdClass
    {
        $query = DB::table('registration_access_intents')->useWritePdo()->where('user_id', $user->getKey())->where('state', 'pending');

        return ($lock ? $query->lockForUpdate() : $query)->first();
    }

    public function whollyUnassigned(User $user): bool
    {
        return ! $user->roles()->useWritePdo()->exists() && ! $user->permissions()->useWritePdo()->exists()
            && (! $this->selection->mode() || ! DB::table('team_memberships')->useWritePdo()->where('user_id', $user->getKey())->exists())
            && ! DB::table('access_requests')->useWritePdo()->where('user_id', $user->getKey())->exists();
    }

    public function matchesPolicy(stdClass $intent): bool
    {
        $policy = $this->selection->policy();
        $current = app(AccessSettings::class)->current();

        return (bool) $policy->enabled && $current['registration_enabled']
            && (int) $intent->generation === (int) $policy->generation
            && (int) $intent->auth_version === $current['version']
            && (string) $intent->issuer_user_id === (string) $policy->issuer_user_id && (int) $intent->issuer_revision === (int) $policy->issuer_revision
            && $intent->team_id === $policy->team_id && (string) $intent->team_lifecycle_revision === (string) $policy->team_lifecycle_revision
            && $this->selection->decodeSnapshot($intent) === $this->selection->decodeSnapshot($policy)
            && now()->lt(Carbon::parse($intent->expires_at));
    }

    public function prospectiveMfa(User $user): bool
    {
        if (! $user->hasVerifiedEmail() || ! $user->isActive()) {
            return false;
        }
        $intent = $this->pendingIntent($user);
        if ($intent === null || (int) $intent->recipient_access_revision !== (int) $user->access_revision || ! $this->whollyUnassigned($user) || ! $this->matchesPolicy($intent) || $this->selection->validSelection($intent) === null) {
            return false;
        }

        return $this->mfa->requiresTargets($intent->team_id === null ? null : (string) $intent->team_id, array_column($this->selection->decodeSnapshot($intent), 'id'));
    }

    public function resolve(stdClass $intent, string $state, string $reason): void
    {
        abort_unless(DB::table('registration_access_intents')->where('id', $intent->id)->where('state', 'pending')->update(['state' => $state, 'resolution' => $reason, 'resolved_at' => now(), 'updated_at' => now()]) === 1, 409);
        app(AdmissionAccess::class)->record('default_access', (string) $intent->id, null, $state.'_'.$reason, 1);
    }
}
