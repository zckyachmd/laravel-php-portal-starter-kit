<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AuthenticationSettings;
use Carbon\CarbonInterface;

final class PasswordLifecycle
{
    /** @return 'first_login'|'expired'|null */
    public function reason(User $user): ?string
    {
        if (! filled($user->getAuthPassword())) {
            return null;
        }
        if ($user->password_change_required) {
            return 'first_login';
        }
        $changedAt = $user->passwordChangedAt();
        if ($changedAt === null) {
            // A legacy account has no reliable prior change timestamp. Do not
            // fabricate one or mass-expire existing credentials on upgrade.
            return null;
        }
        $days = app(RuntimeSettings::class)->read(AuthenticationSettings::class)->password_expiry_days;
        if ($days === null) {
            return null;
        }

        return $changedAt->copy()->addDays($days)->lessThanOrEqualTo(now()) ? 'expired' : null;
    }

    /** @return array{password_change_required: false, password_changed_at: CarbonInterface} */
    public static function changedFields(): array
    {
        return ['password_change_required' => false, 'password_changed_at' => now()];
    }
}
