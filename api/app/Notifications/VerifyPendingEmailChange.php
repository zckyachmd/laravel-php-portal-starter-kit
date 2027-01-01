<?php

namespace App\Notifications;

use App\Models\User;
use App\Services\Mail\PortalMail;
use App\Services\Mail\TrackedMailNotification;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

final class VerifyPendingEmailChange extends Notification implements ShouldBeEncrypted, ShouldQueue, TrackedMailNotification
{
    use Queueable;

    public int $tries = 1;

    public function __construct(private readonly string $verificationUrl, private readonly ?string $accountId = null, private readonly ?int $expiryMinutes = null, private readonly ?string $deliveryId = null, private readonly ?string $generation = null)
    {
        $this->afterCommit();
    }

    public function mailDeliveryId(): ?string
    {
        return $this->deliveryId ?? null;
    }

    public function mailDeliveryEligible(object $notifiable): bool
    {
        if (! $notifiable instanceof AnonymousNotifiable || $this->accountId === null || ($this->generation ?? null) === null) {
            return false;
        }
        $user = User::query()->find($this->accountId);
        if ($user === null || ! is_string($user->pending_email) || ! is_string($user->pending_email_nonce)
            || $user->pendingEmailExpiry()?->isFuture() !== true
            || $notifiable->routeNotificationFor('mail') !== $user->pending_email) {
            return false;
        }

        return hash_equals($this->generation, hash_hmac('sha256', $user->getKey().'|'.$user->pending_email.'|'.$user->pending_email_nonce, (string) config('app.key')));
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return app(PortalMail::class)->pending($this->verificationUrl, $this->accountId ?? null, $this->expiryMinutes ?? null);
    }
}
