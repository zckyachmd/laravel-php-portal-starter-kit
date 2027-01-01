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

final class AccountEmailChanged extends Notification implements ShouldBeEncrypted, ShouldQueue, TrackedMailNotification
{
    use Queueable;

    public int $tries = 1;

    public function __construct(private readonly ?string $accountId = null, private readonly ?string $deliveryId = null)
    {
        $this->afterCommit();
    }

    public function mailDeliveryId(): ?string
    {
        return $this->deliveryId ?? null;
    }

    public function mailDeliveryEligible(object $notifiable): bool
    {
        if (! $notifiable instanceof AnonymousNotifiable || $this->accountId === null) {
            return false;
        }
        $user = User::query()->find($this->accountId);

        return $user !== null && $user->email !== $notifiable->routeNotificationFor('mail');
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return app(PortalMail::class)->changed($this->accountId ?? null);
    }
}
