<?php

namespace App\Auth;

use App\Models\User;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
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
        $query = DB::table('portal_authentication_settings')->useWritePdo()->where('id', 1);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null, 503, 'Authentication policy is unavailable.');

        $version = (int) $row->version;
        abort_unless($version >= 1 && $version <= 9007199254740990, 503, 'Authentication policy is unavailable.');
        $required = match ($row->force_mfa) {
            true, 1, '1', 't', 'true' => true,
            false, 0, '0', 'f', 'false' => false,
            default => abort(503, 'Authentication policy is unavailable.'),
        };

        return ['force_mfa' => $required, 'version' => $version];
    }

    /** @return array{force_mfa: bool, version: int, rules: list<Rule>, targets: list<Target>, teams_mode: string} */
    public function presentation(bool $lock = false): array
    {
        $policy = $this->current($lock);
        $rules = app(MfaPolicyRules::class);

        return [...$policy, 'rules' => $rules->rules(), 'targets' => $rules->targets(), 'teams_mode' => $rules->teamsMode()->value];
    }

    /** @param list<Rule>|null $selection
     * @return array{force_mfa: bool, version: int, rules: list<Rule>, targets: list<Target>, teams_mode: string}
     */
    public function change(User $actor, bool $required, int $expectedVersion, ?array $selection = null): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Authentication policy update requires a transaction.');
        $current = $this->current(lock: true);
        abort_unless($current['version'] === $expectedVersion, 409, 'Authentication policy changed. Reload the current settings.');
        $ruleService = app(MfaPolicyRules::class);
        $previousRules = $ruleService->rules();
        $nextRules = $selection === null ? $previousRules : $ruleService->validateSelection($selection, $previousRules);
        if ($required === $current['force_mfa'] && $previousRules === $nextRules) {
            return $this->presentation();
        }
        abort_if($current['version'] >= 9007199254740990, 503, 'Authentication policy is unavailable.');
        $version = $current['version'] + 1;
        $timestamp = now();
        $affected = DB::table('portal_authentication_settings')
            ->where('id', 1)->where('version', $expectedVersion)
            ->update(['force_mfa' => $required, 'version' => $version, 'updated_at' => $timestamp]);
        abort_unless($affected === 1, 409, 'Authentication policy changed. Reload the current settings.');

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

        return $this->presentation();
    }
}
