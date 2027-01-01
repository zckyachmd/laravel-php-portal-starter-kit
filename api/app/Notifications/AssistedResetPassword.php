<?php

namespace App\Notifications;

use App\Models\User;
use App\Services\Mail\PortalMail;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Notifications\Messages\MailMessage;

final class AssistedResetPassword extends ResetPassword
{
    public function toMail($notifiable): MailMessage
    {
        if (! $notifiable instanceof User) {
            throw new \LogicException('Password recovery recipient is invalid.');
        }

        return app(PortalMail::class)->assistedReset($notifiable, $this->resetUrl($notifiable));
    }
}
