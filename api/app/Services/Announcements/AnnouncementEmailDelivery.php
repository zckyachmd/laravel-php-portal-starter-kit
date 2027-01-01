<?php

namespace App\Services\Announcements;

use App\Enums\Mail\MailDeliveryOutcome;
use App\Enums\Mail\MailDeliverySource;
use App\Jobs\SendAnnouncementEmail;
use App\Models\User;
use App\Notifications\AnnouncementPublishedMail;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\VerificationLink;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\MailDeliveryTransport;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\PortalUrl;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use LogicException;
use Throwable;

final class AnnouncementEmailDelivery
{
    /** @return array{emailAccounts:?int,emailReason:string,emailDelivery:string} */
    public function review(AnnouncementDraft $draft, ?Builder $eligible): array
    {
        if ($eligible === null) {
            return ['emailAccounts' => null, 'emailReason' => 'off', 'emailDelivery' => 'off'];
        }
        if (! $draft->notifyRecipients || ! $draft->notifyEmail) {
            return ['emailAccounts' => 0, 'emailReason' => 'publisher_off', 'emailDelivery' => 'off'];
        }
        if (! app(RuntimeSettings::class)->read(AnnouncementSettings::class)->email_enabled) {
            return ['emailAccounts' => 0, 'emailReason' => 'policy_off', 'emailDelivery' => 'unavailable'];
        }
        if (! app(AnnouncementEmailCapability::class)->configured()) {
            return ['emailAccounts' => 0, 'emailReason' => 'smtp_unavailable', 'emailDelivery' => 'unavailable'];
        }
        $count = (clone $eligible)->whereIn('users.id', DB::table('user_preferences')->whereNotNull('notice_version')->where('news_email_enabled', true)->select('user_id'))->count();

        return ['emailAccounts' => $count, 'emailReason' => $count === 0 ? 'no_opt_in' : 'eligible', 'emailDelivery' => 'available'];
    }

    public function enqueuePublished(AnnouncementDraft $draft, string $announcementId): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        if (! $draft->notifyRecipients || ! $draft->notifyEmail || ! app(AnnouncementEmailCapability::class)->enabled()) {
            return;
        }
        $policy = app(RuntimeSettings::class)->revision(AnnouncementSettings::group())['version'];
        $publishedAt = Carbon::parse(DB::table('announcements')->where('id', $announcementId)->where('publish_generation', 1)->value('published_at'), 'UTC');
        DB::table('announcement_notice_sources as notice')->useWritePdo()
            ->join('user_preferences as preference', 'preference.user_id', '=', 'notice.user_id')
            ->join('users', 'users.id', '=', 'notice.user_id')->where('notice.announcement_id', $announcementId)
            ->where('notice.publish_generation', 1)->whereNotNull('preference.notice_version')->where('preference.news_email_enabled', true)
            ->whereNotExists(fn (Builder $existing) => $existing->selectRaw('1')->from('announcement_email_sources as email')
                ->whereColumn('email.announcement_id', 'notice.announcement_id')->whereColumn('email.publish_generation', 'notice.publish_generation')
                ->whereColumn('email.user_id', 'notice.user_id'))
            ->select('notice.user_id', 'notice.notice_id', 'preference.news_email_version', 'users.email', 'users.access_revision')
            ->chunkById(100, function (Collection $rows) use ($announcementId, $policy, $publishedAt): void {
                foreach ($rows as $row) {
                    // A malformed optional address cannot roll back the actual publication.
                    if (! is_string($row->email) || strlen($row->email) > 254 || filter_var($row->email, FILTER_VALIDATE_EMAIL) === false) {
                        continue;
                    }
                    $id = app(MailDeliveryLedger::class)->queue(MailDeliverySource::Announcement, [
                        ['kind' => 'to', 'address' => $row->email],
                    ], $announcementId, (string) $row->user_id, sourceGeneration: 1, requestedAt: $publishedAt);
                    DB::table('announcement_email_sources')->insert([
                        'announcement_id' => $announcementId, 'publish_generation' => 1, 'user_id' => $row->user_id,
                        'delivery_id' => $id, 'notice_id' => $row->notice_id, 'consent_version' => (int) $row->news_email_version,
                        'policy_version' => $policy, 'access_revision' => (int) $row->access_revision, 'created_at' => now(),
                    ]);
                    DB::afterCommit(static function () use ($id): void {
                        try {
                            SendAnnouncementEmail::dispatch($id);
                        } catch (Throwable) {
                            // The publication remains committed. A known pre-transport queue failure
                            // is retained without replay or recipient diagnostics.
                            try {
                                $ledger = app(MailDeliveryLedger::class);
                                $attempt = $ledger->claim($id);
                                if ($attempt !== null) {
                                    $ledger->finish($id, $attempt, MailDeliveryOutcome::Failed);
                                }
                            } catch (Throwable) {
                                // Recovery/retention will classify a stranded intent; never blind send.
                            }
                        }
                    });
                }
            }, 'notice.user_id', 'user_id');
    }

    public function deliver(string $id): void
    {
        app(MailDeliveryTransport::class)->run($id, function () use ($id): void {
            $eligible = DB::transaction(function () use ($id): ?array {
                AccessMutationLock::acquire();
                if (! app(AnnouncementEmailCapability::class)->enabled()) {
                    return null;
                }
                $source = DB::table('announcement_email_sources')->useWritePdo()->where('delivery_id', $id)->first();
                if ($source === null || (int) $source->publish_generation !== 1
                    || (int) $source->policy_version !== app(RuntimeSettings::class)->revision(AnnouncementSettings::group())['version']) {
                    return null;
                }
                $user = User::query()->useWritePdo()->find($source->user_id);
                if ($user === null || ! $user->isActive() || ! $user->hasVerifiedEmail() || (int) $user->access_revision !== (int) $source->access_revision) {
                    return null;
                }
                $consent = app(AnnouncementEmailPreferences::class)->snapshot($user);
                if (! $consent['enabled'] || $consent['consent_version'] !== (int) $source->consent_version) {
                    return null;
                }
                $recipient = DB::table('mail_delivery_recipients')->where('delivery_id', $id)->where('kind', 'to')->first();
                if ($recipient === null || ! is_string($recipient->encrypted_address)
                    || Crypt::decryptString($recipient->encrypted_address) !== $user->email) {
                    return null;
                }
                if (! DB::table('announcements')->where('id', $source->announcement_id)->where('publish_generation', 1)->where('notify_email', true)->exists()) {
                    return null;
                }
                $destination = app(AnnouncementNoticeAccess::class)->destination($user, (string) $source->notice_id);
                if ($destination === null || $destination['news_announcement_id'] !== $source->announcement_id) {
                    return null;
                }
                $path = $destination['news_team_id'] === null ? '/announcements' : '/workspace/'.$destination['news_team_id'].'/announcements';

                return ['user' => $user, 'url' => app(VerificationLink::class)->publicOrigin().PortalUrl::path($path).'?id='.rawurlencode($destination['news_announcement_id'])];
            });
            if ($eligible !== null) {
                // Current source and recipient are checked immediately before SMTP. No title, body,
                // team name, or automatic authorization is conveyed in this generic alert.
                $eligible['user']->notifyNow(new AnnouncementPublishedMail($eligible['url']));
            }
        });
    }
}
