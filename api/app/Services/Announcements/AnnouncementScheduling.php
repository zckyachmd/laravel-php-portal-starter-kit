<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementMutation;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Queries\Announcements\AnnouncementRecipientQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use App\Support\Announcements\AnnouncementWriteContext;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

final class AnnouncementScheduling
{
    public const ACTIVE = ['scheduled', 'failed'];

    private const COLUMNS = ['id', 'schedule_state', 'schedule_scheduled_at', 'schedule_timezone', 'schedule_actor_user_id', 'schedule_workspace_team_id', 'schedule_actor_access_revision', 'schedule_policy_version', 'schedule_scheduled_revision', 'schedule_created_at'];

    public function __construct(private readonly AnnouncementRuntimeWriteGate $gate, private readonly AnnouncementWriter $writer) {}

    public static function active(string $id): bool
    {
        return DB::table('announcements')->useWritePdo()->where('id', $id)->whereIn('schedule_state', self::ACTIVE)->exists();
    }

    public static function withProjection(Builder $announcements): Builder
    {
        foreach (['schedule_state' => 'schedule_state', 'schedule_scheduled_at' => 'scheduled_at', 'schedule_timezone' => 'scheduled_timezone', 'schedule_failure_code' => 'schedule_failure'] as $column => $alias) {
            $announcements->selectRaw("CASE WHEN announcement.schedule_state IN ('scheduled', 'failed') THEN announcement.$column END AS $alias");
        }

        return $announcements;
    }

    /** @return array{token:string,id:string,revision:int,policy_version:int,scheduled_at:?string,scheduled_timezone:?string,estimated_accounts:?int,notify_recipients:bool,notify_email:bool,estimated_email_accounts:?int,email_reason:string,expires_at:?string} */
    public function review(Request $request, string $id, int $revision, int $policyVersion, ?string $time, ?string $timezone): array
    {
        $instant = $time === null ? null : AnnouncementScheduledTime::parse($time, (string) $timezone);

        return DB::transaction(function () use ($request, $id, $revision, $policyVersion, $instant, $timezone): array {
            AccessMutationLock::acquire();
            $context = $this->gate->reviewContext($request, AnnouncementMutation::Publish, $policyVersion);
            $record = $this->writer->scheduleDraft($context, $id, $revision, $instant);
            $existing = $instant === null ? DB::table('announcements')->useWritePdo()->where('id', $id)->whereIn('schedule_state', self::ACTIVE)->first(self::COLUMNS) : null;
            abort_if($instant === null && $existing === null, 409, 'Announcement has no active schedule.');
            $draft = $record['draft'];
            $token = Str::random(64);
            $request->session()->forget('auth.password_confirmed_at');
            $request->session()->put('portal.news_schedule_review', [
                'hash' => hash('sha256', $token), 'actor' => (string) $context->actor->getKey(), 'team' => $context->ownTeamId,
                'id' => $id, 'revision' => $revision, 'policy' => $policyVersion, 'at' => now()->timestamp,
                'due' => $instant?->toIso8601String(), 'timezone' => $timezone,
            ]);
            $eligible = $instant === null ? null : AnnouncementRecipientQuery::query($context, $draft, $this->gate->recipientUserIds($context, $draft));
            $estimated = $eligible?->count();
            $email = app(AnnouncementEmailDelivery::class)->review($draft, $eligible);

            return ['token' => $token, 'id' => $id, 'revision' => $revision, 'policy_version' => $policyVersion,
                'scheduled_at' => $instant?->toIso8601String() ?? ($existing ? CarbonImmutable::parse($existing->schedule_scheduled_at, 'UTC')->utc()->toIso8601String() : null), 'scheduled_timezone' => $timezone ?? $existing?->schedule_timezone,
                'estimated_accounts' => $estimated, 'notify_recipients' => $draft->notifyRecipients ?? false, 'notify_email' => $draft->notifyEmail ?? false,
                'estimated_email_accounts' => $email['emailAccounts'], 'email_reason' => $email['emailReason'],
                'expires_at' => $instant?->addDays($draft->expiryDays)->toIso8601String()];
        });
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function commit(Request $request, string $id, int $revision, int $policyVersion, string $token, ?string $time, ?string $timezone): array
    {
        $instant = $time === null ? null : AnnouncementScheduledTime::parse($time, (string) $timezone);
        $result = DB::transaction(function () use ($request, $id, $revision, $policyVersion, $token, $instant, $timezone): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, AnnouncementMutation::Publish, $policyVersion);
            $review = $request->session()->get('portal.news_schedule_review');
            $now = now()->timestamp;
            abort_unless(is_array($review) && is_string($review['hash'] ?? null) && hash_equals($review['hash'], hash('sha256', $token))
                && ($review['actor'] ?? null) === (string) $context->actor->getKey() && ($review['team'] ?? null) === $context->ownTeamId
                && ($review['id'] ?? null) === $id && ($review['revision'] ?? null) === $revision && ($review['policy'] ?? null) === $policyVersion
                && ($review['due'] ?? null) === $instant?->toIso8601String() && ($review['timezone'] ?? null) === $timezone
                && is_int($review['at'] ?? null) && $review['at'] <= $now && $now - $review['at'] < 300, 409, 'Review the schedule again.');
            app(AdmissionAccess::class)->freshProof($request);
            abort_unless((int) $request->session()->get('auth.password_confirmed_at') >= $review['at'], 423);
            $this->writer->scheduleDraft($context, $id, $revision, $instant);
            $existing = DB::table('announcements')->useWritePdo()->where('id', $id)->lockForUpdate()->first(self::COLUMNS);
            $next = AnnouncementLifecycle::nextRevision($revision, $revision);
            if ($instant === null) {
                abort_unless($existing !== null && in_array($existing->schedule_state, self::ACTIVE, true), 409);
                DB::table('announcements')->where('id', $id)->update(['schedule_state' => 'cancelled', 'schedule_scheduled_revision' => $next, 'schedule_failure_code' => null, 'schedule_updated_at' => now()]);
                $this->event($id, $context, $next, 'cancelled', CarbonImmutable::parse($existing->schedule_scheduled_at, 'UTC'));
            } else {
                abort_unless($instant->isFuture(), 422);
                DB::table('announcements')->where('id', $id)->update([
                    'schedule_state' => 'scheduled', 'schedule_scheduled_at' => $instant, 'schedule_timezone' => $timezone,
                    'schedule_actor_user_id' => $context->actor->getKey(), 'schedule_workspace_team_id' => $context->ownTeamId,
                    'schedule_actor_access_revision' => $context->actor->access_revision, 'schedule_policy_version' => $policyVersion, 'schedule_scheduled_revision' => $next,
                    'schedule_failure_code' => null, 'schedule_created_at' => $existing->schedule_created_at ?? now(), 'schedule_updated_at' => now(),
                ]);
                $this->event($id, $context, $next, $existing && in_array($existing->schedule_state, self::ACTIVE, true) ? 'rescheduled' : 'scheduled', $instant);
            }
            abort_unless(DB::table('announcements')->where('id', $id)->where('revision', $revision)->where('status', 'draft')
                ->update(['revision' => $next, 'updated_by' => $context->actor->getKey(), 'updated_at' => now()]) === 1, 409);

            return ['id' => $id, 'revision' => $next, 'status' => $instant === null ? 'draft' : 'scheduled', 'publish_generation' => 0];
        });
        $request->session()->forget(['portal.news_schedule_review', 'auth.password_confirmed_at']);

        return $result;
    }

    public function publishDue(): void
    {
        $due = DB::table('announcements')->useWritePdo()->where('schedule_state', 'scheduled')->where('schedule_scheduled_at', '<=', now())
            ->orderBy('schedule_scheduled_at')->orderBy('id')->limit(50)->get(['id', 'schedule_scheduled_revision']);
        foreach ($due as $candidate) {
            try {
                DB::transaction(function () use ($candidate): void {
                    AccessMutationLock::acquire();
                    $locked = DB::table('announcements')->where('id', $candidate->id)->lockForUpdate()->first(self::COLUMNS);
                    if ($locked === null || $locked->schedule_state !== 'scheduled' || $locked->schedule_scheduled_revision !== $candidate->schedule_scheduled_revision || CarbonImmutable::parse($locked->schedule_scheduled_at, 'UTC')->isFuture()) {
                        return;
                    }
                    abort_if(CarbonImmutable::parse($locked->schedule_scheduled_at, 'UTC')->lt(now()->subHours(AnnouncementScheduledTime::MAX_DELAY_HOURS)), 409, 'Schedule review required.');
                    $context = $this->executionContext($locked);
                    $result = $this->writer->publishApprovedSchedule($context, $locked->id, (int) $locked->schedule_scheduled_revision);
                    DB::table('announcements')->where('id', $locked->id)->where('schedule_state', 'scheduled')->where('schedule_scheduled_revision', $locked->schedule_scheduled_revision)
                        ->update(['schedule_state' => 'published', 'schedule_scheduled_revision' => $result['revision'], 'schedule_updated_at' => now()]);
                    $this->event($locked->id, $context, $result['revision'], 'published', CarbonImmutable::parse($locked->schedule_scheduled_at, 'UTC'));
                });
            } catch (HttpExceptionInterface $error) {
                if (in_array($error->getStatusCode(), [403, 404, 409, 422], true)) {
                    try {
                        $this->failCurrent($candidate);
                    } catch (Throwable) {
                        Log::warning('Scheduled announcement state unavailable.');
                    }
                }
            } catch (Throwable) {
                // Transient failure rolls back the publication and remains retryable within the window.
                Log::warning('Scheduled announcement publication unavailable.');
            }
        }
    }

    private function executionContext(stdClass $schedule): AnnouncementWriteContext
    {
        app(AddonPolicy::class)->requireEnabled(AddonKey::News);
        $policy = app(RuntimeSettings::class)->revision(AnnouncementSettings::group(), true)['version'];
        abort_unless($policy === (int) $schedule->schedule_policy_version, 409);
        $actor = User::query()->useWritePdo()->whereKey($schedule->schedule_actor_user_id)->lockForUpdate()->first();
        abort_unless($actor && $actor->isActive() && $actor->hasVerifiedEmail() && (int) $actor->access_revision === (int) $schedule->schedule_actor_access_revision, 403);
        $mode = app(InstallationProfile::class)->verifyMarker();
        if ($schedule->schedule_workspace_team_id === null) {
            $grants = app(PortalSession::class)->grantedCapabilities($actor);
            abort_unless(array_diff([PortalSession::ENTRY_PERMISSION, 'announcements.view', 'announcements.manage', 'announcements.publish'], $grants) === [], 403);
        } else {
            abort_unless($mode === TeamsMode::TeamWorkspace, 404);
            $grants = app(AnnouncementCurrentEligibility::class)->teamActorPermissions($actor, $schedule->schedule_workspace_team_id, adminRequired: true);
            abort_unless(array_diff(['team.announcements.view', 'team.announcements.manage', 'team.announcements.publish'], $grants) === [], 403);
        }

        return new AnnouncementWriteContext($actor, $mode, $schedule->schedule_workspace_team_id);
    }

    private function failCurrent(stdClass $candidate): void
    {
        DB::transaction(function () use ($candidate): void {
            AccessMutationLock::acquire();
            $schedule = DB::table('announcements')->where('id', $candidate->id)->lockForUpdate()->first(self::COLUMNS);
            if ($schedule === null || $schedule->schedule_state !== 'scheduled' || $schedule->schedule_scheduled_revision !== $candidate->schedule_scheduled_revision) {
                return;
            }
            DB::table('announcements')->where('id', $candidate->id)->update(['schedule_state' => 'failed', 'schedule_failure_code' => 'review_required', 'schedule_updated_at' => now()]);
            DB::table('announcement_schedule_events')->insert([
                'id' => (string) Str::uuid7(), 'announcement_id' => $schedule->id,
                'actor_user_id' => $schedule->schedule_actor_user_id, 'workspace_team_id' => $schedule->schedule_workspace_team_id,
                'revision' => $schedule->schedule_scheduled_revision, 'action' => 'failed',
                'scheduled_at' => $schedule->schedule_scheduled_at, 'created_at' => now(),
            ]);
        });
    }

    private function event(string $id, AnnouncementWriteContext $context, int $revision, string $action, CarbonImmutable $due): void
    {
        DB::table('announcement_schedule_events')->insert([
            'id' => (string) Str::uuid7(), 'announcement_id' => $id, 'actor_user_id' => $context->actor->getKey(),
            'workspace_team_id' => $context->ownTeamId, 'revision' => $revision, 'action' => $action,
            'scheduled_at' => $due, 'created_at' => now(),
        ]);
    }
}
