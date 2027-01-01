<?php

namespace App\Actions\Fortify;

use App\Models\User;
use App\Services\Account\PendingEmailChange;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PasswordLifecycle;
use App\Services\Auth\PasswordRules;
use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Support\Facades\Validator;
use Laravel\Fortify\Contracts\ResetsUserPasswords;

final class ResetUserPassword implements ResetsUserPasswords
{
    public function __construct(private readonly DatabaseSessions $sessions) {}

    /** @param array<string,mixed> $input */
    public function reset(User $user, array $input): void
    {
        $validated = Validator::make($input, ['password' => PasswordRules::newPassword()])->validate();

        $this->sessions->revoke($user);
        app(RecoveryCodeRotation::class)->forgetUser($user);
        $user->forceFill(['password' => $validated['password'], ...PendingEmailChange::clearFields(), ...PasswordLifecycle::changedFields()])->save();
    }
}
