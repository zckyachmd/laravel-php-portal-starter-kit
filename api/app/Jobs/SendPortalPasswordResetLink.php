<?php

namespace App\Jobs;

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

    public function __construct(public readonly string $email) {}

    public function handle(): void
    {
        try {
            DB::transaction(function (): void {
                // Serialize both generation and reset for the matching user;
                // the provider still applies its native expiry/throttle.
                User::query()->where('email', $this->email)->lockForUpdate()->first();
                Password::broker()->sendResetLink(['email' => $this->email]);
            });
        } catch (Throwable) {
            // Do not serialize recipient addresses, reset tokens or transport
            // exception details in queue failure diagnostics.
            throw new RuntimeException('Password reset notification processing failed.');
        }
    }
}
