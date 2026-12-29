<?php

namespace App\Jobs;

use App\Auth\AccessSettings;
use App\Models\User;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use RuntimeException;
use Throwable;

final class SendPortalPasswordResetLink implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public int $backoff = 60;

    public ?int $recoveryEpoch = null;

    public function __construct(public readonly string $email, ?int $recoveryEpoch = null)
    {
        $this->recoveryEpoch = $recoveryEpoch;
    }

    public function handle(): void
    {
        try {
            DB::transaction(function (): void {
                // Serialize both generation and reset for the matching user;
                // the provider still applies its native expiry/throttle.
                $user = User::query()->where('email', $this->email)->lockForUpdate()->first();
                $policy = app(AccessSettings::class)->current(lock: true);
                if (! $user || ! filled($user->getAuthPassword()) || ! $policy['forgot_password_enabled']
                    || ! $policy['reset_email_enabled'] || $this->recoveryEpoch !== $policy['recovery_epoch']) {
                    return;
                }
                Password::broker()->sendResetLink(['email' => $this->email]);
            });
        } catch (Throwable) {
            // Do not serialize recipient addresses, reset tokens or transport
            // exception details in queue failure diagnostics.
            throw new RuntimeException('Password reset notification processing failed.');
        }
    }
}
