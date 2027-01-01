<?php

namespace App\Notifications;

use App\Models\User;
use App\Services\Mail\PortalMail;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use LogicException;

final class PortalInvitation extends Notification
{
    public function __construct(private readonly string $url, private readonly int $minutes) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        if (! $notifiable instanceof User && ! $notifiable instanceof AnonymousNotifiable) {
            throw new LogicException('Invitation recipient is invalid.');
        }

        return app(PortalMail::class)->invitation($notifiable instanceof User ? $notifiable : null, $this->url, $this->minutes);
    }
}
