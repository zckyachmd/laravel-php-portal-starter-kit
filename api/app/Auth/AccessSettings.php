<?php

namespace App\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;

final class AccessSettings
{
    public const VIEW = 'settings.access.view';

    public const MANAGE = 'settings.access.manage';

    /** @return array{registration_enabled: bool, forgot_password_enabled: bool, reset_email_enabled: bool, version: int, recovery_epoch: int} */
    public function current(bool $lock = false): array
    {
        $query = DB::table('portal_authentication_settings')->useWritePdo()->where('id', 1);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null, 503, 'Access policy is unavailable.');
        $version = (int) $row->version;
        $epoch = (int) $row->recovery_epoch;
        abort_unless($version >= 1 && $version <= 9007199254740990 && $epoch >= 1 && $epoch <= 9007199254740990, 503, 'Access policy is unavailable.');

        return [
            'registration_enabled' => $this->boolean($row->registration_enabled),
            'forgot_password_enabled' => $this->boolean($row->forgot_password_enabled),
            'reset_email_enabled' => $this->boolean($row->reset_email_enabled),
            'version' => $version,
            'recovery_epoch' => $epoch,
        ];
    }

    /** @return array{registration_enabled: bool, forgot_password_enabled: bool, reset_email_enabled: bool, version: int} */
    public function presentation(): array
    {
        $settings = $this->current();
        unset($settings['recovery_epoch']);

        return $settings;
    }

    private function boolean(mixed $value): bool
    {
        return match ($value) {
            true, 1, '1', 't', 'true' => true,
            false, 0, '0', 'f', 'false' => false,
            default => abort(503, 'Access policy is unavailable.'),
        };
    }

    /** @return array{registration_enabled: bool, forgot_password_enabled: bool, reset_email_enabled: bool, version: int} */
    public function change(User $actor, bool $registration, bool $forgot, bool $reset, int $expectedVersion): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Access policy update requires a transaction.');
        $old = $this->current(lock: true);
        abort_unless($old['version'] === $expectedVersion, 409, 'Access policy changed. Reload the current settings.');
        if ($old['registration_enabled'] === $registration && $old['forgot_password_enabled'] === $forgot && $old['reset_email_enabled'] === $reset) {
            return $this->presentation();
        }
        abort_if($old['version'] >= 9007199254740990 || $old['recovery_epoch'] >= 9007199254740990, 503, 'Access policy is unavailable.');
        $version = $old['version'] + 1;
        $epoch = $old['recovery_epoch'] + (int) ($old['forgot_password_enabled'] !== $forgot || $old['reset_email_enabled'] !== $reset);
        $timestamp = now();
        $values = ['registration_enabled' => $registration, 'forgot_password_enabled' => $forgot, 'reset_email_enabled' => $reset, 'version' => $version];

        $changed = DB::table('portal_authentication_settings')->where('id', 1)->where('version', $expectedVersion)
            ->update([...$values, 'recovery_epoch' => $epoch, 'updated_at' => $timestamp]);
        abort_unless($changed === 1, 409, 'Access policy changed. Reload the current settings.');

        if ($old['reset_email_enabled'] !== $reset) {
            // Invalidate the entire configured broker token set on either transition.
            // Using the same database transaction prevents old issued links from reviving.
            $this->invalidateResetTokens();
        }

        DB::table('portal_access_setting_changes')->insert([
            'actor_user_id' => $actor->getKey(),
            'previous_registration_enabled' => $old['registration_enabled'],
            'previous_forgot_password_enabled' => $old['forgot_password_enabled'],
            'previous_reset_email_enabled' => $old['reset_email_enabled'],
            ...$values,
            'created_at' => $timestamp,
        ]);

        return $values;
    }

    private function invalidateResetTokens(): void
    {
        $broker = config('auth.defaults.passwords');
        $config = config('auth.passwords.'.$broker);
        abort_unless(is_array($config) && ($config['provider'] ?? null) === 'users'
            && ($config['driver'] ?? 'database') === 'database'
            && (! isset($config['connection']) || $config['connection'] === config('database.default'))
            && is_string($config['table'] ?? null), 503, 'Password recovery service is unavailable.');
        DB::table($config['table'])->delete();
    }
}
