<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementMutation;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;

/** Deliberately not bound until exact News permission/feature activation is reviewed. */
interface AnnouncementWriteGate
{
    public function authorize(Request $request, AnnouncementMutation $action, int $expectedPolicyVersion): AnnouncementWriteContext;

    public function assertScope(AnnouncementWriteContext $context, AnnouncementDraft $draft, AnnouncementMutation $action): void;

    /** Server-owned query selecting eligible reader user IDs, not an actor-provided recipient list. */
    public function recipientUserIds(AnnouncementWriteContext $context, AnnouncementDraft $draft): Builder;
}
