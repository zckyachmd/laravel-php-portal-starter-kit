<?php

namespace App\Enums\Mail;

enum MailDeliverySource: string
{
    case Verify = 'verify';
    case Reset = 'reset';
    case AssistedReset = 'assisted_reset';
    case Invitation = 'invitation';
    case PendingEmail = 'pending';
    case ChangedEmail = 'changed';
    case Announcement = 'announcement';
}
