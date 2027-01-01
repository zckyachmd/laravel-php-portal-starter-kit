<?php

namespace App\Actions\Fortify;

use App\Models\User;
use App\Services\Auth\PasswordLifecycle;
use App\Services\Auth\PasswordRules;
use App\Services\Mail\TransactionalMail;
use App\Services\Settings\RuntimeSettings;
use App\Services\Settings\UsernamePolicy;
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
        app(TransactionalMail::class)->ensureAvailable();

        return $this->createAccount($input);
    }

    /** @param array<string,mixed> $input */
    public function createBootstrapAdministrator(#[\SensitiveParameter] array $input): User
    {
        throw_unless(DB::transactionLevel() > 0 && ! User::query()->exists(), \LogicException::class, 'Bootstrap credentials are only valid for a fresh installation.');

        return $this->createAccount($input);
    }

    /** @param array<string,mixed> $input */
    private function createAccount(#[\SensitiveParameter] array $input): User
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
                return DB::transaction(function () use ($validated, $username, $input): User {
                    app(RuntimeSettings::class)->revision('authentication', true);
                    Validator::make($input, ['password' => PasswordRules::newPassword()])->validate();
                    if (isset($validated['username'])) {
                        app(UsernamePolicy::class)->validate($username);
                    }
                    $user = new User([
                        'name' => $validated['name'],
                        'username' => $username,
                        'email' => $validated['email'],
                        'password' => $validated['password'],
                    ]);
                    $user->forceFill(PasswordLifecycle::changedFields());
                    $user->save();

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
