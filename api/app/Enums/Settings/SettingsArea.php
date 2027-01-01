<?php

namespace App\Enums\Settings;

use App\Services\Settings\AccessSettings;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\AuthenticationSettings;
use App\Services\Settings\OperationsPolicy;

enum SettingsArea
{
    case Application;
    case Access;
    case Authentication;
    case Operations;

    /** @return array{string,string} */
    public function permissions(): array
    {
        return match ($this) {
            self::Application => [ApplicationSettings::VIEW, ApplicationSettings::MANAGE],
            self::Access => [AccessSettings::VIEW, AccessSettings::MANAGE],
            self::Authentication => [AuthenticationSettings::VIEW, AuthenticationSettings::MANAGE],
            self::Operations => [OperationsPolicy::VIEW, OperationsPolicy::MANAGE],
        };
    }
}
