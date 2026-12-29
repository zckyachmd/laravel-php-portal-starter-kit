<?php

namespace App\Auth;

use App\Models\User;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use Illuminate\Support\Facades\DB;

final class AccessSettings
{
    public const VIEW = 'settings.access.view';

    public const MANAGE = 'settings.access.manage';

    /** @return array{registration_enabled: bool, forgot_password_enabled: bool, reset_email_enabled: bool, invitation_enabled: bool, version: int, recovery_epoch: int, invitation_epoch: int} */
    public function current(bool $lock = false): array
    {
        $query = DB::table('portal_authentication_settings')->useWritePdo()->where('id', 1);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null, 503, 'Access policy is unavailable.');
        $version = (int) $row->version;
        $epoch = (int) $row->recovery_epoch;
        $invitationEpoch = (int) $row->invitation_epoch;
        abort_unless($version >= 1 && $version <= 9007199254740990 && $epoch >= 1 && $epoch <= 9007199254740990 && $invitationEpoch >= 1 && $invitationEpoch <= 9007199254740990, 503, 'Access policy is unavailable.');

        return [
            'registration_enabled' => $this->boolean($row->registration_enabled),
            'forgot_password_enabled' => $this->boolean($row->forgot_password_enabled),
            'reset_email_enabled' => $this->boolean($row->reset_email_enabled),
            'invitation_enabled' => $this->boolean($row->invitation_enabled),
            'version' => $version,
            'recovery_epoch' => $epoch,
            'invitation_epoch' => $invitationEpoch,
        ];
    }

    /** @return array{registration_enabled: bool, forgot_password_enabled: bool, reset_email_enabled: bool, invitation_enabled: bool, version: int} */
    public function presentation(): array
    {
        $settings = $this->current();
        unset($settings['recovery_epoch'], $settings['invitation_epoch']);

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

    /** @return array{registration_enabled: bool, forgot_password_enabled: bool, reset_email_enabled: bool, invitation_enabled: bool, version: int} */
    public function change(User $actor, bool $registration, bool $forgot, bool $reset, int $expectedVersion, ?bool $invitation = null): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Access policy update requires a transaction.');
        $old = $this->current(lock: true);
        $invitation ??= $old['invitation_enabled'];
        abort_unless($old['version'] === $expectedVersion, 409, 'Access policy changed. Reload the current settings.');
        if ($old['registration_enabled'] === $registration && $old['forgot_password_enabled'] === $forgot && $old['reset_email_enabled'] === $reset && $old['invitation_enabled'] === $invitation) {
            return $this->presentation();
        }
        abort_if($old['version'] >= 9007199254740990 || $old['recovery_epoch'] >= 9007199254740990 || $old['invitation_epoch'] >= 9007199254740990, 503, 'Access policy is unavailable.');
        $version = $old['version'] + 1;
        $epoch = $old['recovery_epoch'] + (int) ($old['forgot_password_enabled'] !== $forgot || $old['reset_email_enabled'] !== $reset);
        $invitationEpoch = $old['invitation_epoch'] + (int) ($old['invitation_enabled'] !== $invitation);
        $timestamp = now();
        $values = ['registration_enabled' => $registration, 'forgot_password_enabled' => $forgot, 'reset_email_enabled' => $reset, 'invitation_enabled' => $invitation, 'version' => $version];

        $changed = DB::table('portal_authentication_settings')->where('id', 1)->where('version', $expectedVersion)
            ->update([...$values, 'recovery_epoch' => $epoch,
                'invitation_epoch' => $invitationEpoch, 'updated_at' => $timestamp]);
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
            'previous_invitation_enabled' => $old['invitation_enabled'],
            ...$values,
            'created_at' => $timestamp,
        ]);

        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::AccessPolicy, $version);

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
