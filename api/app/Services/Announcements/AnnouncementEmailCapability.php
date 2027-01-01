<?php

namespace App\Services\Announcements;

use App\Services\Mail\TransactionalMail;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;

final class AnnouncementEmailCapability
{
    public function configured(): bool
    {
        return app(TransactionalMail::class)->available();
    }

    public function enabled(): bool
    {
        if (! $this->configured()) {
            return false;
        }
        $settings = app(RuntimeSettings::class)->read(AnnouncementSettings::class);

        return $settings->enabled && $settings->email_enabled;
    }
}
