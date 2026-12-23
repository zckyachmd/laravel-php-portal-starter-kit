<?php

namespace App\Actions\Fortify;

use App\Auth\DatabaseSessions;
use App\Auth\PasswordRules;
use App\Auth\PendingEmailChange;
use App\Models\User;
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
        $user->forceFill(['password' => $validated['password'], ...PendingEmailChange::clearFields()])->save();
    }
}
