<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementEvent;
use App\Enums\Announcements\AnnouncementMutation;
use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Announcements\AnnouncementStatus;
use App\Enums\Installation\TeamsMode;
use App\Queries\Announcements\AnnouncementRecipientQuery;
use App\Services\Access\AccessMutationLock;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use DateTimeImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use stdClass;

/** Internal persistence stage only. No route registration, notification, fanout or raw-content audit. */
final class AnnouncementWriter
{
    public function __construct(private readonly AnnouncementWriteGate $gate, private readonly ?AnnouncementLifecycleIntegration $lifecycle = null) {}

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function create(Request $request, AnnouncementDraft $draft, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $draft, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, AnnouncementMutation::Manage, $policyVersion);
            $this->assertScope($context, $draft, AnnouncementMutation::Manage);
            abort_if($draft->notifyEmail === true && ($draft->notifyRecipients === false || ! app(AnnouncementEmailCapability::class)->enabled()), 422, 'Announcement email is unavailable.');
            AnnouncementPin::assertNewTime($draft->pinnedUntil, now(), now()->addDays($draft->expiryDays));
            $id = (string) Str::uuid7();
            DB::table('announcements')->insert([
                'id' => $id, 'status' => AnnouncementStatus::Draft->value, 'revision' => 1, 'publish_generation' => 0,
                ...$this->fields($draft), 'created_by' => $context->actor->getKey(), 'updated_by' => $context->actor->getKey(),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->replaceAudience($id, $context->mode, $draft);
            $this->lifecycle?->mutationCommitted($context, $draft, $id, 1, AnnouncementEvent::DraftCreated);

            return $this->result($this->locked($id));
        });
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function update(Request $request, string $id, int $expectedRevision, AnnouncementDraft $draft, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $id, $expectedRevision, $draft, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, AnnouncementMutation::Manage, $policyVersion);
            $row = $this->locked($id);
            $before = $this->storedDraft($context->mode, $row);
            $this->assertScope($context, $before, AnnouncementMutation::Manage);
            $this->assertScope($context, $draft, AnnouncementMutation::Manage);
            abort_if(AnnouncementScheduling::active($id), 409, 'Cancel the schedule before changing announcement content.');
            $status = AnnouncementStatus::from($row->status);
            // Legacy clients omitting a pin end or notification choice must not change it.
            $until = $draft->pinned ? ($draft->pinUntilSpecified ? $draft->pinnedUntil : $before->pinnedUntil) : null;
            $notify = $draft->notifyRecipients ?? $before->notifyRecipients;
            $email = $draft->notifyEmail ?? $before->notifyEmail ?? false;
            abort_if($draft->notifyEmail === true && $notify === false, 422, 'Enable recipient notifications before selecting email.');
            if ($notify === false) {
                $email = false;
            }
            abort_if($email && ! $before->notifyEmail && ! app(AnnouncementEmailCapability::class)->enabled(), 422, 'Announcement email is unavailable.');
            abort_if($status === AnnouncementStatus::Published && ($notify !== $before->notifyRecipients || $email !== $before->notifyEmail), 409, 'Notification choice is locked after publishing.');
            $draft = new AnnouncementDraft($draft->title, $draft->bodyMarkdown, $draft->scope, $draft->teamIds, $draft->expiryDays, $draft->pinned, AnnouncementPin::output($until), true, $notify, $email);
            $expires = $status === AnnouncementStatus::Published ? Carbon::parse($row->expires_at, 'UTC') : now()->addDays($draft->expiryDays);
            if ($draft->pinnedUntil !== $before->pinnedUntil || $draft->expiryDays !== $before->expiryDays) {
                AnnouncementPin::assertNewTime($draft->pinnedUntil, now(), $expires);
            }
            $next = $this->nextRevision($row, $expectedRevision);
            $this->requireLifecycle(fn () => AnnouncementLifecycle::assertEditable($status, $before, $draft));
            if ($status === AnnouncementStatus::Published && $expires->gt(now()) && AnnouncementPin::active($draft->pinned, $draft->pinnedUntil, now())) {
                $this->assertPinAvailable($context->mode, $id, $draft);
            }
            $this->write($id, $expectedRevision, [
                ...$this->fields($draft), 'revision' => $next, 'updated_by' => $context->actor->getKey(), 'updated_at' => now(),
            ]);
            if ($status === AnnouncementStatus::Draft) {
                $this->replaceAudience($id, $context->mode, $draft);
            }
            $this->lifecycle?->mutationCommitted($context, $draft, $id, $next, AnnouncementEvent::DraftUpdated);

            return $this->result($this->locked($id));
        });
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function publish(Request $request, string $id, int $expectedRevision, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $id, $expectedRevision, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, AnnouncementMutation::Publish, $policyVersion);
            abort_if(AnnouncementScheduling::active($id), 409, 'Cancel the schedule before publishing now.');

            return $this->publishLocked($context, $id, $expectedRevision);
        });
    }

    /** Called only by the scheduler after rechecking stored actor, policy, revision and exact target. */
    public function publishApprovedSchedule(AnnouncementWriteContext $context, string $id, int $expectedRevision): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);

        return $this->publishLocked($context, $id, $expectedRevision);
    }

    private function publishLocked(AnnouncementWriteContext $context, string $id, int $expectedRevision): array
    {
        $row = $this->locked($id);
        $draft = $this->storedDraft($context->mode, $row);
        $this->assertScope($context, $draft, AnnouncementMutation::Publish);
        if ($this->sameReplay($row, $expectedRevision, $context, AnnouncementStatus::Published)) {
            return $this->result($row);
        }
        $next = $this->nextRevision($row, $expectedRevision);
        $this->requireLifecycle(fn () => AnnouncementLifecycle::assertPublishable(AnnouncementStatus::from($row->status), (int) $row->publish_generation));
        AnnouncementPin::assertNewTime($draft->pinnedUntil, now(), now()->addDays($draft->expiryDays));
        if ($draft->pinned) {
            $this->assertPinAvailable($context->mode, $id, $draft);
        }
        $published = DateTimeImmutable::createFromInterface(now())->setTimezone(new \DateTimeZone('UTC'));
        $expires = AnnouncementLifecycle::expiresAt($published, $draft->expiryDays);
        $this->write($id, $expectedRevision, [
            'status' => AnnouncementStatus::Published->value, 'revision' => $next, 'publish_generation' => 1,
            'published_revision' => $next, 'published_at' => $published, 'expires_at' => $expires, 'updated_at' => $published, 'updated_by' => $context->actor->getKey(),
        ]);
        $this->recordEligibleRecipients($context, $draft, $id, $published);
        $this->lifecycle?->mutationCommitted($context, $draft, $id, $next, AnnouncementEvent::Published);

        return $this->result($this->locked($id));
    }

    /** @return array{row:stdClass,draft:AnnouncementDraft} */
    public function scheduleDraft(AnnouncementWriteContext $context, string $id, int $expectedRevision, ?DateTimeImmutable $scheduledAt): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        $row = $this->locked($id);
        $this->nextRevision($row, $expectedRevision);
        $this->requireLifecycle(fn () => AnnouncementLifecycle::assertPublishable(AnnouncementStatus::from($row->status), (int) $row->publish_generation));
        $draft = $this->storedDraft($context->mode, $row);
        if ($scheduledAt !== null) {
            $this->assertScope($context, $draft, AnnouncementMutation::Publish);
            AnnouncementPin::assertNewTime($draft->pinnedUntil, Carbon::instance($scheduledAt), Carbon::instance(AnnouncementLifecycle::expiresAt($scheduledAt, $draft->expiryDays)));
        } else {
            $this->gate->assertScope($context, $draft, AnnouncementMutation::Publish);
        }

        return ['row' => $row, 'draft' => $draft];
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function archive(Request $request, string $id, int $expectedRevision, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $id, $expectedRevision, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, AnnouncementMutation::Archive, $policyVersion);
            $row = $this->locked($id);
            $draft = $this->storedDraft($context->mode, $row);
            $this->assertScope($context, $draft, AnnouncementMutation::Archive);
            if ($this->sameReplay($row, $expectedRevision, $context, AnnouncementStatus::Archived)) {
                return $this->result($row);
            }
            $next = $this->nextRevision($row, $expectedRevision);
            $this->requireLifecycle(fn () => AnnouncementLifecycle::assertArchivable(AnnouncementStatus::from($row->status), (int) $row->publish_generation));
            $this->write($id, $expectedRevision, [
                'status' => AnnouncementStatus::Archived->value, 'revision' => $next, 'archived_revision' => $next, 'archived_at' => now(),
                'updated_at' => now(), 'updated_by' => $context->actor->getKey(),
            ]);
            $this->lifecycle?->mutationCommitted($context, $draft, $id, $next, AnnouncementEvent::Archived);

            return $this->result($this->locked($id));
        });
    }

    private function assertScope(AnnouncementWriteContext $context, AnnouncementDraft $draft, AnnouncementMutation $action): void
    {
        if ($context->ownTeamId !== null) {
            abort_unless($draft->scope === AnnouncementScope::Teams && $draft->teamIds === [strtolower($context->ownTeamId)], 404);
        }
        $active = $context->mode === TeamsMode::TeamWorkspace && $draft->scope === AnnouncementScope::Teams
            ? DB::table('teams')->useWritePdo()->whereIn('id', $draft->teamIds)->where('active', true)->orderBy('id')->lockForUpdate()->pluck('id')->all()
            : [];
        // Archiving an already published item with a subsequently archived target is safe for an
        // authorized application manager. Feature-gate authorization is still required.
        if ($action === AnnouncementMutation::Archive && $context->mode === TeamsMode::TeamWorkspace && $context->ownTeamId === null && $draft->scope === AnnouncementScope::Teams) {
            $active = DB::table('teams')->useWritePdo()->whereIn('id', $draft->teamIds)->orderBy('id')->lockForUpdate()->pluck('id')->all();
        }
        $this->requireLifecycle(fn () => $draft->assertAudience($context->mode, $active, $context->ownTeamId));
        $this->gate->assertScope($context, $draft, $action);
    }

    private function locked(string $id): stdClass
    {
        abort_unless(Str::isUuid($id), 404);
        $row = DB::table('announcements')->useWritePdo()->where('id', $id)->lockForUpdate()->first();
        abort_unless($row !== null, 404);

        return $row;
    }

    private function storedDraft(TeamsMode $mode, stdClass $row): AnnouncementDraft
    {
        $scope = AnnouncementScope::from($row->scope_kind);
        $teams = $mode === TeamsMode::TeamWorkspace
            ? DB::table('announcement_teams')->useWritePdo()->where('announcement_id', $row->id)->orderBy('team_id')->pluck('team_id')->all()
            : [];

        $pinned = match ($row->pinned) {
            true, 1, '1', 't' => true,
            false, 0, '0', 'f' => false,
            default => abort(503, 'Announcement is unavailable.'),
        };

        return new AnnouncementDraft($row->title, $row->body_markdown, $scope, $teams, (int) $row->expiry_days, $pinned, AnnouncementPin::output($row->pinned_until), true, AnnouncementPin::boolean($row->notify_recipients), AnnouncementPin::boolean($row->notify_email ?? false));
    }

    /** @return array<string,mixed> */
    private function fields(AnnouncementDraft $draft): array
    {
        return [
            'title' => $draft->title, 'body_markdown' => $draft->bodyMarkdown,
            'scope_kind' => $draft->scope->value, 'expiry_days' => $draft->expiryDays, 'pinned' => $draft->pinned,
            'pinned_until' => $draft->pinnedUntil, 'notify_recipients' => $draft->notifyRecipients ?? true,
            'notify_email' => $draft->notifyEmail ?? false,
        ];
    }

    private function replaceAudience(string $id, TeamsMode $mode, AnnouncementDraft $draft): void
    {
        if ($mode !== TeamsMode::TeamWorkspace) {
            return;
        }
        DB::table('announcement_teams')->where('announcement_id', $id)->delete();
        if ($draft->teamIds !== []) {
            DB::table('announcement_teams')->insert(array_map(fn (string $teamId): array => ['announcement_id' => $id, 'team_id' => $teamId], $draft->teamIds));
        }
    }

    private function assertPinAvailable(TeamsMode $mode, string $id, AnnouncementDraft $draft): void
    {
        $query = DB::table('announcements as pinned')->useWritePdo()->where('pinned.id', '<>', $id)
            ->where('pinned.scope_kind', $draft->scope->value)->where('pinned.status', AnnouncementStatus::Published->value)
            ->where('pinned.pinned', true)->where('pinned.published_at', '<=', now())->where('pinned.expires_at', '>', now())
            ->where(fn (Builder $pin) => $pin->whereNull('pinned.pinned_until')->orWhere('pinned.pinned_until', '>', now()));
        if ($mode === TeamsMode::TeamWorkspace && $draft->scope === AnnouncementScope::Teams) {
            $query->whereExists(fn (Builder $targets) => $targets->selectRaw('1')->from('announcement_teams as target')
                ->whereColumn('target.announcement_id', 'pinned.id')->whereIn('target.team_id', $draft->teamIds));
        }
        abort_if($query->exists(), 409, 'A pinned announcement already exists in this scope.');
    }

    private function recordEligibleRecipients(AnnouncementWriteContext $context, AnnouncementDraft $draft, string $id, DateTimeImmutable $published): void
    {
        $eligible = AnnouncementRecipientQuery::query($context, $draft, $this->gate->recipientUserIds($context, $draft));
        $eligible->select('users.id')->chunkById(250, function ($accounts) use ($id, $published): void {
            DB::table('announcement_recipients')->insert($accounts->map(fn ($account): array => [
                'announcement_id' => $id, 'publish_generation' => 1, 'user_id' => $account->id, 'recorded_at' => $published,
            ])->all());
        }, 'users.id', 'id');
    }

    private function nextRevision(stdClass $row, int $expectedRevision): int
    {
        try {
            return AnnouncementLifecycle::nextRevision((int) $row->revision, $expectedRevision);
        } catch (InvalidArgumentException) {
            abort(409, 'Announcement changed. Reload before continuing.');
        }
    }

    private function requireLifecycle(callable $check): void
    {
        try {
            $check();
        } catch (InvalidArgumentException) {
            abort(409, 'Announcement scope or lifecycle is unavailable.');
        }
    }

    /** @param array<string,mixed> $fields */
    private function write(string $id, int $expectedRevision, array $fields): void
    {
        abort_unless(DB::table('announcements')->where('id', $id)->where('revision', $expectedRevision)->update($fields) === 1, 409, 'Announcement changed. Reload before continuing.');
    }

    private function sameReplay(stdClass $row, int $expected, AnnouncementWriteContext $context, AnnouncementStatus $status): bool
    {
        $recorded = $status === AnnouncementStatus::Published ? $row->published_revision : $row->archived_revision;

        return $expected >= 1 && $expected < AnnouncementLifecycle::MAX_REVISION && (int) $row->revision === $expected + 1
            && (int) $recorded === $expected + 1 && $row->status === $status->value && (int) $row->publish_generation === 1
            && (string) $row->updated_by === (string) $context->actor->getKey();
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    private function result(stdClass $row): array
    {
        return [
            'id' => (string) $row->id, 'revision' => (int) $row->revision, 'status' => $row->status,
            'publish_generation' => (int) $row->publish_generation,
        ];
    }
}
