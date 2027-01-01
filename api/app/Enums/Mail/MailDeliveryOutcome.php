<?php

namespace App\Enums\Mail;

enum MailDeliveryOutcome: string
{
    case Accepted = 'accepted';
    case Failed = 'failed';
    case Uncertain = 'uncertain';
    case Skipped = 'skipped';

    public function failureCode(): ?string
    {
        return match ($this) {
            self::Accepted, self::Skipped => null,
            self::Failed => 'pre_transport_failure',
            self::Uncertain => 'acceptance_unknown',
        };
    }
}
