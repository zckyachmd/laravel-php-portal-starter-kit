<?php

namespace App\Jobs;

use App\Services\Announcements\AnnouncementEmailDelivery;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class SendAnnouncementEmail implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public bool $failOnTimeout = true;

    public function __construct(public readonly string $deliveryId) {}

    public function handle(AnnouncementEmailDelivery $mail): void
    {
        $mail->deliver($this->deliveryId);
    }
}
