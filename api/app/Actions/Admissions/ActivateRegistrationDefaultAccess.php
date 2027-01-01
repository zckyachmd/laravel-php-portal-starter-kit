<?php

namespace App\Actions\Admissions;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\AppRoleDirectory;
use App\Services\Access\RegistrationDefaultIntent;
use App\Services\Access\RegistrationDefaultSelection;
use App\Services\Auth\MfaPolicyRules;
use App\Services\Auth\PortalSession;
use App\Services\Realtime\AuthorizationInvalidation;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamMembershipService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

final class ActivateRegistrationDefaultAccess
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly TeamMembershipService $memberships,
        private readonly AppRoleDirectory $roles,
        private readonly RuntimeSettings $runtime,
        private readonly MfaPolicyRules $mfa,
        private readonly RegistrationDefaultSelection $selection,
        private readonly RegistrationDefaultIntent $intents,
    ) {}

    /** Claim only the current account's stamped intent, never caller-supplied IDs. */
    public function execute(Request $request): void
    {
        $account = $this->portal->user();
        abort_unless($account !== null, 401);
        DB::transaction(function () use ($account, $request): void {
            AccessMutationLock::acquire();
            $user = User::query()->useWritePdo()->whereKey($account->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($this->portal->validCredentialSession($request, $user), 403);
            Auth::guard('web')->setUser($user);
            $intent = $this->intents->pendingIntent($user, true);
            if ($intent === null) {
                return;
            }
            $this->runtime->revision('authentication', true);
            // Only retire a legitimate authenticated attempt. Do not consume an
            // intent on an incomplete verification/password/MFA workflow.
            $state = $this->portal->stateForUser($request, $user);
            abort_unless(in_array($state, ['access_required', 'authenticated', 'team_workspace'], true), 403);
            if ($state !== 'access_required' || (int) $intent->recipient_access_revision !== (int) $user->access_revision || ! $this->intents->whollyUnassigned($user)) {
                $this->intents->resolve($intent, 'skipped', 'existing_access');

                return;
            }
            $selection = $this->intents->matchesPolicy($intent) ? $this->selection->validSelection($intent) : null;
            if ($selection === null || $selection['issuer']->is($user)) {
                $this->intents->resolve($intent, 'skipped', 'stale_policy');

                return;
            }
            $issuer = User::query()->useWritePdo()->whereKey($selection['issuer']->getKey())->lockForUpdate()->firstOrFail();
            $team = $selection['team'] === null ? null : $this->memberships->lockTeam((string) $selection['team']->getKey());
            // Check the security gates under the same lock as grant, including
            // prospective target MFA. A race can only delay, never bypass.
            $ids = array_column($selection['snapshot'], 'id');
            if ($this->mfa->requiresTargets($team?->getKey(), $ids)) {
                abort_unless($this->portal->validFactorProof($request, $user) || $this->portal->validPasskeyProof($request, $user), 403);
            }
            $before = AppAdminInvariant::before();
            if ($team === null) {
                foreach ($ids as $id) {
                    abort_unless($this->roles->grantLocked($issuer, $user, $id), 409);
                }
                abort_unless(User::query()->whereKey($user->getKey())->where('access_revision', '<', RuntimeSettings::MAX_VERSION)->increment('access_revision') === 1, 503);
                app(AuthorizationInvalidation::class)->accounts([(string) $user->getKey()]);
            } else {
                $membership = $this->memberships->grantLocked($team, $user, $ids, false);
                $this->memberships->recordChangeLocked($team, $issuer, 'member.assigned', (string) $membership->getKey(), ['role_ids' => $ids, 'team_admin' => false, 'source' => 'registration_default']);
            }
            AppAdminInvariant::assertPreserved($before);
            $this->intents->resolve($intent, 'granted', 'approved_default');
        });
    }
}
