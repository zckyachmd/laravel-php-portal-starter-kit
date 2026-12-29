<?php

namespace App\Auth;

use App\Models\User;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use App\Services\Settings\PasskeyPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Services\Settings\UsernamePolicy;
use App\Settings\AuthenticationSettings as AuthenticationPolicy;
use Illuminate\Support\Facades\DB;

/**
 * @phpstan-import-type Rule from MfaPolicyRules
 * @phpstan-import-type Target from MfaPolicyRules
 */
final class AuthenticationSettings
{
    public const VIEW = 'settings.authentication.view';

    public const MANAGE = 'settings.authentication.manage';

    /** @return array{force_mfa: bool, version: int} */
    public function current(bool $lock = false): array
    {
        $runtime = app(RuntimeSettings::class);
        $clock = $runtime->revision('authentication', $lock);
        $settings = $runtime->read(AuthenticationPolicy::class);
        abort_unless($lock || $clock === $runtime->revision('authentication'), 409, 'Authentication policy changed. Reload current settings.');

        return ['force_mfa' => $settings->force_mfa, 'version' => $clock['version']];
    }

    /** @return array{force_mfa: bool, version: int, password_expiry_days:?int, passkeys_enabled:bool, passkeys_capable:bool, passkeys_available:bool, allow_username_sign_in:bool, allow_username_edit:bool, username_pattern:string, username_min_length:int, username_max_length:int, username_allowed_separators:list<string>, password_min_length:int, password_require_uppercase:bool, password_require_lowercase:bool, password_require_digit:bool, password_require_symbol:bool, rules: list<Rule>, targets: list<Target>, teams_mode: string} */
    public function presentation(bool $lock = false): array
    {
        $policy = $this->current($lock);
        $rules = app(MfaPolicyRules::class);

        $settings = app(RuntimeSettings::class)->read(AuthenticationPolicy::class);
        $capable = app(PasskeyPolicy::class)->capable();

        return [...$policy, 'password_expiry_days' => $settings->password_expiry_days, 'passkeys_enabled' => $settings->passkeys_enabled, 'passkeys_capable' => $capable, 'passkeys_available' => $settings->passkeys_enabled && $capable, 'allow_username_sign_in' => $settings->allow_username_sign_in,
            ...app(UsernamePolicy::class)->presentation(),
            'password_min_length' => $settings->password_min_length,
            'password_require_uppercase' => $settings->password_require_uppercase, 'password_require_lowercase' => $settings->password_require_lowercase, 'password_require_digit' => $settings->password_require_digit, 'password_require_symbol' => $settings->password_require_symbol, 'rules' => $rules->rules(), 'targets' => $rules->targets(), 'teams_mode' => $rules->teamsMode()->value];
    }

    /** @param list<Rule>|null $selection
     * @param  array<string,mixed>  $changes
     * @return array{force_mfa: bool, version: int, password_expiry_days:?int, passkeys_enabled:bool, passkeys_capable:bool, passkeys_available:bool, allow_username_sign_in:bool, allow_username_edit:bool, username_pattern:string, username_min_length:int, username_max_length:int, username_allowed_separators:list<string>, password_min_length:int, password_require_uppercase:bool, password_require_lowercase:bool, password_require_digit:bool, password_require_symbol:bool, rules: list<Rule>, targets: list<Target>, teams_mode: string}
     */
    public function change(User $actor, bool $required, int $expectedVersion, ?array $selection = null, array $changes = []): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Authentication policy update requires a transaction.');
        $current = $this->current(lock: true);
        abort_unless($current['version'] === $expectedVersion, 409, 'Authentication policy changed. Reload the current settings.');
        $ruleService = app(MfaPolicyRules::class);
        $previousRules = $ruleService->rules();
        $nextRules = $selection === null ? $previousRules : $ruleService->validateSelection($selection, $previousRules);
        $runtime = app(RuntimeSettings::class);
        $policy = $runtime->read(AuthenticationPolicy::class);
        $previousPolicy = [
            'password_expiry_days' => $policy->password_expiry_days, 'passkeys_enabled' => $policy->passkeys_enabled,
            'allow_username_sign_in' => $policy->allow_username_sign_in, 'allow_username_edit' => $policy->allow_username_edit,
            'username_pattern' => $policy->username_pattern, 'username_min_length' => $policy->username_min_length, 'username_max_length' => $policy->username_max_length, 'username_allowed_separators' => $policy->username_allowed_separators,
            'password_min_length' => $policy->password_min_length, 'password_require_uppercase' => $policy->password_require_uppercase, 'password_require_lowercase' => $policy->password_require_lowercase, 'password_require_digit' => $policy->password_require_digit, 'password_require_symbol' => $policy->password_require_symbol,
        ];
        $nextPolicy = [...$previousPolicy, ...array_intersect_key($changes, $previousPolicy)];
        abort_if($nextPolicy['username_min_length'] > $nextPolicy['username_max_length'], 422, 'The minimum username length cannot exceed its maximum.');
        $nextPolicy['username_allowed_separators'] = UsernamePolicy::separators($nextPolicy['username_pattern'], $nextPolicy['username_allowed_separators']);
        app(PasskeyPolicy::class)->assertTransition($policy->passkeys_enabled, $nextPolicy['passkeys_enabled']);
        if ($required === $current['force_mfa'] && $previousRules === $nextRules && $previousPolicy === $nextPolicy) {
            return $this->presentation();
        }
        abort_if($current['version'] >= 9007199254740990, 503, 'Authentication policy is unavailable.');
        $version = $current['version'] + 1;
        $timestamp = now();
        $runtime->advance('authentication', $expectedVersion);
        $runtime->save($policy, ['force_mfa' => $required, ...$nextPolicy]);
        if ($previousPolicy !== $nextPolicy) {
            $runtime->audit($actor, 'authentication', $version, [...$previousPolicy, 'force_mfa' => $current['force_mfa'], 'rules_count' => count($previousRules)], [...$nextPolicy, 'force_mfa' => $required, 'rules_count' => count($nextRules)]);
        }

        if ($required !== $current['force_mfa']) {
            DB::table('portal_authentication_setting_changes')->insert([
                'actor_user_id' => $actor->getKey(),
                'previous_force_mfa' => $current['force_mfa'],
                'force_mfa' => $required,
                'version' => $version,
                'created_at' => $timestamp,
            ]);
        }
        if ($previousRules !== $nextRules) {
            $ruleService->replace($actor, $previousRules, $nextRules, $version);
        }

        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::MfaPolicy, $version);
        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::AccessPolicy, $version);

        return $this->presentation();
    }
}
