<?php

namespace App\Auth;

use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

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
        $days = filter_var(DB::table('portal_authentication_settings')->useWritePdo()->where('id', 1)->value('password_expiry_days'), FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 36500],
        ]);
        if ($days === false) {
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
