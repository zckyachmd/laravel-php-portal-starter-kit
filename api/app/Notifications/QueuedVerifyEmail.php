<?php

namespace App\Notifications;

use App\Models\User;
use App\Services\Mail\TrackedMailNotification;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;

final class QueuedVerifyEmail extends VerifyEmail implements ShouldBeEncrypted, ShouldQueue, TrackedMailNotification
{
    use Queueable;

    public int $tries = 1;

    public function __construct(private readonly ?string $deliveryId = null)
    {
        $this->afterCommit();
    }

    public function mailDeliveryId(): ?string
    {
        return $this->deliveryId ?? null;
    }

    public function mailDeliveryEligible(object $notifiable): bool
    {
        $fresh = $notifiable instanceof User ? $notifiable->fresh() : null;

        return $fresh instanceof User && ! $fresh->hasVerifiedEmail() && $fresh->email === $notifiable->email;
    }
}
