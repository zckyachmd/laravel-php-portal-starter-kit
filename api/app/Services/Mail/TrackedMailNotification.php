<?php

namespace App\Services\Mail;

interface TrackedMailNotification
{
    public function mailDeliveryId(): ?string;

    public function mailDeliveryEligible(object $notifiable): bool;
}
