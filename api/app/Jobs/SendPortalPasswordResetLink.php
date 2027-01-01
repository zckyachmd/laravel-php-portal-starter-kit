<?php

namespace App\Jobs;

use App\Enums\Mail\MailDeliveryOutcome;
use App\Enums\Mail\MailDeliverySource;
use App\Models\User;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\MailDeliveryTransport;
use App\Services\Mail\TransactionalMail;
use App\Services\Settings\AccessSettings;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

final class SendPortalPasswordResetLink implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $backoff = 60;

    public ?int $recoveryEpoch = null;

    private ?string $deliveryId = null;

    private ?int $requestedAt = null;

    public function __construct(public readonly string $email, ?int $recoveryEpoch = null)
    {
        $this->recoveryEpoch = $recoveryEpoch;
        $this->deliveryId = (string) Str::uuid7();
        $this->requestedAt = now()->timestamp;
    }

    public function handle(): void
    {
        try {
            if (! app(TransactionalMail::class)->available()) {
                throw new RuntimeException('Email delivery is temporarily unavailable.');
            }
            if ($this->deliveryId === null) {
                throw new RuntimeException('A mail delivery intent is required.');
            }
            // Public recovery remains indistinguishable for existing/nonexisting addresses.
            // Create a durable intent only for a currently eligible account, not arbitrary submitted addresses.
            $intent = DB::transaction(function (): ?array {
                $user = User::query()->where('email', $this->email)->lockForUpdate()->first();
                $policy = app(AccessSettings::class)->current(lock: true);
                if (! $user || ! filled($user->getAuthPassword()) || ! $policy['forgot_password_enabled']
                    || ! $policy['reset_email_enabled'] || $this->recoveryEpoch !== $policy['recovery_epoch']) {
                    return null;
                }

                $id = app(MailDeliveryLedger::class)->queue(MailDeliverySource::Reset, [
                    ['kind' => 'to', 'address' => $user->email],
                ], accountId: (string) $user->getKey(), intentId: $this->deliveryId, sourceGeneration: $this->recoveryEpoch, requestedAt: $this->requestedAt === null ? null : Carbon::createFromTimestampUTC($this->requestedAt));

                return ['id' => $id, 'account_id' => (string) $user->getKey()];
            });
            if ($intent === null) {
                return;
            }
            $outcome = app(MailDeliveryTransport::class)->run($intent['id'], fn () => DB::transaction(function () use ($intent): void {
                // Serialize both generation and reset for the matching user;
                // the provider still applies its native expiry/throttle.
                $user = User::query()->where('email', $this->email)->lockForUpdate()->first();
                $policy = app(AccessSettings::class)->current(lock: true);
                if (! $user || (string) $user->getKey() !== $intent['account_id'] || ! filled($user->getAuthPassword()) || ! $policy['forgot_password_enabled']
                    || ! $policy['reset_email_enabled'] || $this->recoveryEpoch !== $policy['recovery_epoch']) {
                    return;
                }
                Password::broker()->sendResetLink(['email' => $this->email]);
            }));
            if ($outcome === MailDeliveryOutcome::Failed || $outcome === MailDeliveryOutcome::Uncertain) {
                throw new RuntimeException('Mail notification did not complete.');
            }
        } catch (Throwable) {
            // Do not serialize recipient addresses, reset tokens or transport
            // exception details in queue failure diagnostics.
            throw new RuntimeException('Password reset notification processing failed.');
        }
    }
}
