<?php

namespace App\Services\Settings;

use App\Models\User;
use App\Services\Auth\PasskeyAvailability;
use App\Services\Auth\PortalSession;

final class PasskeyPolicy
{
    public function capable(): bool
    {
        return app(PasskeyAvailability::class)->trustedDeploymentOrigin() !== null;
    }

    public function available(): bool
    {
        return app(PasskeyAvailability::class)->enabled();
    }

    public function assertTransition(bool $old, bool $next): void
    {
        if ($old === $next) {
            return;
        }
        if ($next) {
            abort_unless($this->capable(), 422, 'Passkeys are unavailable in this deployment.');

            return;
        }
        // Optional sign-in keys can be disabled when a viable password remains.
        // Required intent, targeted/global MFA, and passwordless credentials
        // must never be stranded by a product-level policy transition.
        $portal = app(PortalSession::class);
        User::query()->useWritePdo()->whereNull('deactivated_at')->whereHas('passkeys')->chunkById(100, function ($accounts) use ($portal): void {
            foreach ($accounts as $user) {
                $unsafe = blank($user->getAuthPassword()) || ($portal->requiresEnrolledPasskey($user) && ! $portal->hasConfirmedFactor($user));
                abort_if($unsafe, 409, 'Some active accounts still rely on passkeys. Configure an alternative verified method before disabling them.');
            }
        });
    }
}
