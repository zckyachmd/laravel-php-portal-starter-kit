<?php

namespace App\News;

use App\Inbox\AccountInbox;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use LogicException;

final class NewsDefaultLifecycleIntegration implements NewsLifecycleIntegration
{
    public function __construct(
        private readonly AccountInbox $inbox,
        private readonly NewsCurrentEligibility $eligibility,
        private readonly NewsInvalidation $invalidation,
    ) {}

    public function available(): bool
    {
        return Schema::hasTable('portal_news_events')
            && Schema::hasTable('portal_news_notice_sources')
            && Schema::hasTable('portal_announcement_recipients')
            && Schema::hasColumn('portal_announcement_recipients', 'push_state')
            && Schema::hasColumn('portal_announcements', 'publish_eligible_count')
            && Schema::hasColumn('account_notification_preferences', 'news_push_enabled')
            && DB::table('portal_settings_revisions')->useWritePdo()->where('domain', 'announcements_content')->exists();
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        // Both current eligible readers and old recipient snapshots must clear stale views on disable.
        $this->invalidation->affected(DB::table('users')->useWritePdo()->where(function (Builder $accounts): void {
            $accounts->whereIn('users.id', $this->eligibility->affectedReaderIds())
                ->orWhereIn('users.id', DB::table('portal_announcement_recipients')->select('user_id'));
        })->select('users.id'));
    }

    public function mutationCommitted(NewsWriteContext $context, NewsDraft $draft, string $id, int $revision, NewsEvent $event): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $scopes = $draft->scope === NewsScope::Global ? [null] : $draft->teamIds;
        DB::table('portal_news_events')->insert(array_map(fn (?string $team): array => [
            'id' => (string) Str::uuid7(), 'announcement_id' => $id, 'team_id' => $team,
            'actor_user_id' => $context->actor->getKey(), 'action' => $event->value, 'version' => $revision, 'created_at' => now(),
        ], $scopes));
        if ($event === NewsEvent::Published) {
            DB::table('portal_announcement_recipients')->useWritePdo()->where('announcement_id', $id)->where('publish_generation', 1)
                ->select('user_id')->chunkById(100, function (Collection $rows) use ($id): void {
                    $users = User::query()->useWritePdo()->whereIn('id', $rows->pluck('user_id')->all())->get();
                    foreach ($users as $user) {
                        $this->inbox->recordNewsPublished($user, $id, 1);
                    }
                }, 'user_id');
            $snapshot = DB::table('portal_announcement_recipients')->useWritePdo()->where('announcement_id', $id)->where('publish_generation', 1);
            DB::table('portal_announcements')->where('id', $id)->where('publish_generation', 1)->update([
                'publish_eligible_count' => (clone $snapshot)->count(), 'publish_inbox_count' => (clone $snapshot)->where('inbox_created', true)->count(),
            ]);
        }
        if ($event !== NewsEvent::DraftCreated && ($event !== NewsEvent::DraftUpdated
            || DB::table('portal_announcements')->useWritePdo()->where('id', $id)->where('publish_generation', 1)->exists())) {
            // Scoped current readers plus historical recipients. No announcement content is broadcast.
            $this->invalidation->affected(DB::table('users')->useWritePdo()->where(function (Builder $accounts) use ($context, $draft, $id): void {
                $accounts->whereIn('users.id', NewsRecipientSelection::query($context, $draft, $this->eligibility->readerUserIds($context, $draft))->select('users.id'))
                    ->orWhereIn('users.id', DB::table('portal_announcement_recipients')->where('announcement_id', $id)->select('user_id'));
            })->select('users.id'));
        }
    }
}
