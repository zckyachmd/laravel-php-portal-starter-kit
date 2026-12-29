<?php

namespace App\Realtime;

use App\Auth\AccessSettings;
use App\Auth\AuthenticationSettings;

enum InvalidationTopic: string
{
    case AccessPolicy = 'access-policy';
    case MfaPolicy = 'mfa-policy';

    public function permission(): string
    {
        return match ($this) {
            self::AccessPolicy => AccessSettings::VIEW,
            self::MfaPolicy => AuthenticationSettings::VIEW,
        };
    }
}
