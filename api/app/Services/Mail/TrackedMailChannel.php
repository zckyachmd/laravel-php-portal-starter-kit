<?php

namespace App\Services\Mail;

use App\Enums\Mail\MailDeliveryOutcome;
use Illuminate\Notifications\Channels\MailChannel;
use Illuminate\Notifications\Notification;
use RuntimeException;

final class TrackedMailChannel extends MailChannel
{
    public function send($notifiable, Notification $notification)
    {
        if (! $notification instanceof TrackedMailNotification) {
            // Source jobs with their own claimed intent use the original channel.
            // The native MessageSending boundary rejects an unclaimed send.
            return parent::send($notifiable, $notification);
        }
        $id = $notification->mailDeliveryId();
        if ($id === null) {
            throw new RuntimeException('A mail delivery intent is required.');
        }

        $result = null;
        $outcome = app(MailDeliveryTransport::class)->run($id, function () use ($notifiable, $notification, &$result): void {
            if ($notification->mailDeliveryEligible($notifiable)) {
                $result = parent::send($notifiable, $notification);
            }
        });
        if ($outcome === MailDeliveryOutcome::Failed || $outcome === MailDeliveryOutcome::Uncertain) {
            throw new RuntimeException('Mail notification did not complete.');
        }

        return $result;
    }
}
