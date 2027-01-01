<?php

namespace App\Enums\Realtime;

use App\Services\Settings\AccessSettings;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\AuthenticationSettings;
use App\Services\Settings\OperationsPolicy;

enum InvalidationTopic: string
{
    case ApplicationPolicy = 'application-policy';
    case OperationsPolicy = 'operations-policy';
    case AccessPolicy = 'access-policy';
    case MfaPolicy = 'mfa-policy';

    public function permission(): string
    {
        return match ($this) {
            self::ApplicationPolicy => ApplicationSettings::VIEW,
            self::OperationsPolicy => OperationsPolicy::VIEW,
            self::AccessPolicy => AccessSettings::VIEW,
            self::MfaPolicy => AuthenticationSettings::VIEW,
        };
    }
}
