<?php

namespace App\Actions\Fortify;

use App\Auth\PasswordLifecycle;
use App\Auth\PasswordRules;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\CreatesNewUsers;

final class CreateNewUser implements CreatesNewUsers
{
    /** @param array<string,mixed> $input */
    public function create(array $input): User
    {
        if (is_string($input['username'] ?? null)) {
            $input['username'] = Str::lower($input['username']);
        }
        $validated = Validator::make($input, [
            'name' => ['required', 'string', 'max:255'],
            'username' => ['sometimes', 'required', 'string', 'regex:'.User::USERNAME_PATTERN, Rule::unique('users', 'username')],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')],
            'password' => PasswordRules::newPassword(),
        ])->validate();

        $explicitUsername = $validated['username'] ?? null;
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $username = $explicitUsername ?? 'user-'.Str::lower(Str::random(24));

            try {
                return DB::transaction(function () use ($validated, $username): User {
                    $user = new User([
                        'name' => $validated['name'],
                        'username' => $username,
                        'email' => $validated['email'],
                        'password' => $validated['password'],
                    ]);
                    $user->forceFill(PasswordLifecycle::changedFields())->save();

                    return $user;
                });
            } catch (UniqueConstraintViolationException) {
                Validator::make($input, [
                    'email' => [Rule::unique('users', 'email')],
                ])->validate();
                if ($explicitUsername !== null) {
                    throw ValidationException::withMessages(['username' => ['The username is unavailable.']]);
                }
                // The database constraint arbitrates generated-handle collisions.
                // Retry only the rolled-back creation; no session or mail exists yet.
            }
        }

        abort(503, 'Could not create the account. Please try again.');
    }
}
