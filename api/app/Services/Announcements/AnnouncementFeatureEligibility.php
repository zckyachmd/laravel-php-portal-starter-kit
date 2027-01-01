<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementMutation;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use Illuminate\Database\Query\Builder;

/** The active module audience/read adapter must be explicitly registered before runtime use. */
interface AnnouncementFeatureEligibility
{
    public function assertWriter(AnnouncementWriteContext $context, AnnouncementDraft $draft, AnnouncementMutation $action): void;

    /** Query selects only current exact feature-authorized readers, with scope/admission enforced. */
    public function readerUserIds(AnnouncementWriteContext $context, AnnouncementDraft $draft): Builder;
}
