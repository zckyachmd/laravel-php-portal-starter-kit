<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementEvent;
use App\Enums\Announcements\AnnouncementScope;
use App\Models\User;
use App\Queries\Announcements\AnnouncementRecipientQuery;
use App\Services\Audit\WorkflowActivity;
use App\Services\Notifications\AccountNoticeRecorder;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use LogicException;

final class AnnouncementDefaultLifecycleIntegration implements AnnouncementLifecycleIntegration
{
    public function __construct(
        private readonly AccountNoticeRecorder $inbox,
        private readonly AnnouncementCurrentEligibility $eligibility,
        private readonly AnnouncementInvalidation $invalidation,
    ) {}

    public function available(): bool
    {
        return DB::table('settings_revisions')->useWritePdo()->where('domain', 'announcements_content')->exists();
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        // Both current eligible readers and old recipient snapshots must clear stale views on disable.
        $this->invalidation->affected(DB::table('users')->useWritePdo()->where(function (Builder $accounts): void {
            $accounts->whereIn('users.id', $this->eligibility->affectedReaderIds())
                ->orWhereIn('users.id', DB::table('announcement_recipients')->where('snapshot', true)->select('user_id'));
        })->select('users.id'));
    }

    public function mutationCommitted(AnnouncementWriteContext $context, AnnouncementDraft $draft, string $id, int $revision, AnnouncementEvent $event): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $scopes = $draft->scope === AnnouncementScope::Global ? [null] : $draft->teamIds;
        foreach ($scopes as $team) {
            app(WorkflowActivity::class)->announcement($context->actor, $id, $team, $event->value, $revision);
        }
        if ($event === AnnouncementEvent::Published) {
            if ($draft->notifyRecipients) {
                DB::table('announcement_recipients')->where('snapshot', true)->useWritePdo()->where('announcement_id', $id)->where('publish_generation', 1)
                    ->select('user_id')->chunkById(100, function (Collection $rows) use ($id): void {
                        $users = User::query()->useWritePdo()->whereIn('id', $rows->pluck('user_id')->all())->get();
                        foreach ($users as $user) {
                            $this->inbox->recordAnnouncementPublished($user, $id, 1);
                        }
                    }, 'user_id');
            }
            app(AnnouncementEmailDelivery::class)->enqueuePublished($draft, $id);
            $snapshot = DB::table('announcement_recipients')->where('snapshot', true)->useWritePdo()->where('announcement_id', $id)->where('publish_generation', 1);
            DB::table('announcements')->where('id', $id)->where('publish_generation', 1)->update([
                'publish_eligible_count' => (clone $snapshot)->count(), 'publish_inbox_count' => (clone $snapshot)->where('inbox_created', true)->count(),
            ]);
        }
        if ($event !== AnnouncementEvent::DraftCreated && ($event !== AnnouncementEvent::DraftUpdated
            || DB::table('announcements')->useWritePdo()->where('id', $id)->where('publish_generation', 1)->exists())) {
            // Scoped current readers plus historical recipients. No announcement content is broadcast.
            $this->invalidation->affected(DB::table('users')->useWritePdo()->where(function (Builder $accounts) use ($context, $draft, $id): void {
                $accounts->whereIn('users.id', AnnouncementRecipientQuery::query($context, $draft, $this->eligibility->readerUserIds($context, $draft))->select('users.id'))
                    ->orWhereIn('users.id', DB::table('announcement_recipients')->where('snapshot', true)->where('announcement_id', $id)->select('user_id'));
            })->select('users.id'));
        }
    }
}
