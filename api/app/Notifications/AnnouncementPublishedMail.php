<?php

namespace App\Notifications;

use App\Models\User;
use App\Services\Mail\PortalMail;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use LogicException;

final class AnnouncementPublishedMail extends Notification
{
    public function __construct(private readonly string $url) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        if (! $notifiable instanceof User) {
            throw new LogicException('Announcement email recipient is invalid.');
        }

        return app(PortalMail::class)->announcement($notifiable, $this->url);
    }
}
