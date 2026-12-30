<?php

namespace App\Services\Account;

use App\Models\User;
use App\Services\Settings\ApplicationSettings;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** @phpstan-import-type SettingSnapshot from ApplicationSettings */
final class AccountPreferences
{
    public function __construct(private readonly ApplicationSettings $settings) {}

    /** @return array{locale:string,timezone:string,appearance:string,locale_locked:bool,timezone_locked:bool,default_locale:string,default_timezone:string,default_appearance:string} */
    public function effective(User $user): array
    {
        return $this->resolve($user, $this->settings->current());
    }

    /** @param array{locale:string,timezone:string,appearance:string} $values @return array{locale:string,timezone:string,appearance:string,locale_locked:bool,timezone_locked:bool,default_locale:string,default_timezone:string,default_appearance:string} */
    public function update(User $user, array $values): array
    {
        return DB::transaction(function () use ($user, $values): array {
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $policy = $this->settings->current(lock: true);
            $effective = $this->resolve($locked, $policy);
            $errors = [];
            foreach (['locale', 'timezone'] as $field) {
                if ($policy[$field.'_locked'] && $values[$field] !== $effective[$field]) {
                    $errors[$field] = ['This preference is managed by the application.'];
                }
            }
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }
            $personal = $locked->preferences()->first();
            $changes = [];
            foreach (['locale', 'timezone', 'appearance'] as $field) {
                if (($field !== 'appearance' && $policy[$field.'_locked']) || $values[$field] === $effective[$field]) {
                    continue;
                }
                $changes[$field] = $values[$field];
            }
            if ($changes !== []) {
                $locked->preferences()->updateOrCreate([], $changes + [
                    'locale' => $personal?->locale,
                    'timezone' => $personal?->timezone,
                    'appearance' => $personal?->appearance,
                ]);
            }

            return $this->resolve($locked, $policy);
        });
    }

    /** @param SettingSnapshot $policy @return array{locale:string,timezone:string,appearance:string,locale_locked:bool,timezone_locked:bool,default_locale:string,default_timezone:string,default_appearance:string} */
    private function resolve(User $user, array $policy): array
    {
        $personal = $user->preferences()->first();

        return [
            'locale' => $policy['locale_locked'] ? $policy['default_locale'] : ($personal->locale ?? $policy['default_locale']),
            'timezone' => $policy['timezone_locked'] ? $policy['default_timezone'] : ($personal->timezone ?? $policy['default_timezone']),
            'appearance' => $personal->appearance ?? $policy['default_appearance'],
            'locale_locked' => $policy['locale_locked'],
            'timezone_locked' => $policy['timezone_locked'],
            'default_locale' => $policy['default_locale'],
            'default_timezone' => $policy['default_timezone'],
            'default_appearance' => $policy['default_appearance'],
        ];
    }
}
