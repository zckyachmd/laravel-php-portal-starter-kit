<?php

namespace App\News;

use App\Access\AccessMutationLock;
use App\Access\AppAdminInvariant;
use App\Installation\TeamsMode;
use App\Teams\TeamWorkspaceAccess;
use DateTimeImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use stdClass;

/** Internal persistence stage only. No route registration, notification, fanout or raw-content audit. */
final class NewsWriter
{
    public function __construct(private readonly NewsWriteGate $gate) {}

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function create(Request $request, NewsDraft $draft, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $draft, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, NewsMutation::Manage, $policyVersion);
            $this->assertScope($context, $draft, NewsMutation::Manage);
            $id = (string) Str::uuid7();
            DB::table('portal_announcements')->insert([
                'id' => $id, 'status' => NewsStatus::Draft->value, 'revision' => 1, 'publish_generation' => 0,
                ...$this->fields($draft), 'created_by' => $context->actor->getKey(), 'updated_by' => $context->actor->getKey(),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->replaceAudience($id, $context->mode, $draft);

            return $this->result($this->locked($id));
        });
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function update(Request $request, string $id, int $expectedRevision, NewsDraft $draft, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $id, $expectedRevision, $draft, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, NewsMutation::Manage, $policyVersion);
            $row = $this->locked($id);
            $before = $this->storedDraft($context->mode, $row);
            $this->assertScope($context, $before, NewsMutation::Manage);
            $this->assertScope($context, $draft, NewsMutation::Manage);
            $status = NewsStatus::from($row->status);
            $next = $this->nextRevision($row, $expectedRevision);
            $this->requireLifecycle(fn () => NewsLifecycle::assertEditable($status, $before, $draft));
            if ($status === NewsStatus::Published && $draft->pinned) {
                $this->assertPinAvailable($context->mode, $id, $draft);
            }
            $this->write($id, $expectedRevision, [
                ...$this->fields($draft), 'revision' => $next, 'updated_by' => $context->actor->getKey(), 'updated_at' => now(),
            ]);
            if ($status === NewsStatus::Draft) {
                $this->replaceAudience($id, $context->mode, $draft);
            }

            return $this->result($this->locked($id));
        });
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function publish(Request $request, string $id, int $expectedRevision, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $id, $expectedRevision, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, NewsMutation::Publish, $policyVersion);
            $row = $this->locked($id);
            $draft = $this->storedDraft($context->mode, $row);
            $this->assertScope($context, $draft, NewsMutation::Publish);
            if ($this->sameReplay($row, $expectedRevision, $context, NewsStatus::Published)) {
                return $this->result($row);
            }
            $next = $this->nextRevision($row, $expectedRevision);
            $this->requireLifecycle(fn () => NewsLifecycle::assertPublishable(NewsStatus::from($row->status), (int) $row->publish_generation));
            if ($draft->pinned) {
                $this->assertPinAvailable($context->mode, $id, $draft);
            }
            $published = DateTimeImmutable::createFromInterface(now())->setTimezone(new \DateTimeZone('UTC'));
            $expires = NewsLifecycle::expiresAt($published, $draft->expiryDays);
            $this->write($id, $expectedRevision, [
                'status' => NewsStatus::Published->value, 'revision' => $next, 'publish_generation' => 1,
                'published_revision' => $next, 'published_at' => $published, 'expires_at' => $expires, 'updated_at' => $published, 'updated_by' => $context->actor->getKey(),
            ]);
            $this->recordEligibleRecipients($context, $draft, $id, $published);

            return $this->result($this->locked($id));
        });
    }

    /** @return array{id:string,revision:int,status:string,publish_generation:int} */
    public function archive(Request $request, string $id, int $expectedRevision, int $policyVersion): array
    {
        return DB::transaction(function () use ($request, $id, $expectedRevision, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->authorize($request, NewsMutation::Archive, $policyVersion);
            $row = $this->locked($id);
            $draft = $this->storedDraft($context->mode, $row);
            $this->assertScope($context, $draft, NewsMutation::Archive);
            if ($this->sameReplay($row, $expectedRevision, $context, NewsStatus::Archived)) {
                return $this->result($row);
            }
            $next = $this->nextRevision($row, $expectedRevision);
            $this->requireLifecycle(fn () => NewsLifecycle::assertArchivable(NewsStatus::from($row->status), (int) $row->publish_generation));
            $this->write($id, $expectedRevision, [
                'status' => NewsStatus::Archived->value, 'revision' => $next, 'archived_revision' => $next, 'archived_at' => now(),
                'updated_at' => now(), 'updated_by' => $context->actor->getKey(),
            ]);

            return $this->result($this->locked($id));
        });
    }

    private function assertScope(NewsWriteContext $context, NewsDraft $draft, NewsMutation $action): void
    {
        if ($context->ownTeamId !== null) {
            abort_unless($draft->scope === NewsScope::Teams && $draft->teamIds === [strtolower($context->ownTeamId)], 404);
        }
        $active = $context->mode === TeamsMode::TeamWorkspace && $draft->scope === NewsScope::Teams
            ? DB::table('teams')->useWritePdo()->whereIn('id', $draft->teamIds)->where('active', true)->orderBy('id')->lockForUpdate()->pluck('id')->all()
            : [];
        // Archiving an already published item with a subsequently archived target is safe for an
        // authorized application manager. Feature-gate authorization is still required.
        if ($action === NewsMutation::Archive && $context->mode === TeamsMode::TeamWorkspace && $context->ownTeamId === null && $draft->scope === NewsScope::Teams) {
            $active = DB::table('teams')->useWritePdo()->whereIn('id', $draft->teamIds)->orderBy('id')->lockForUpdate()->pluck('id')->all();
        }
        $this->requireLifecycle(fn () => $draft->assertAudience($context->mode, $active, $context->ownTeamId));
        $this->gate->assertScope($context, $draft, $action);
    }

    private function locked(string $id): stdClass
    {
        abort_unless(Str::isUuid($id), 404);
        $row = DB::table('portal_announcements')->useWritePdo()->where('id', $id)->lockForUpdate()->first();
        abort_unless($row !== null, 404);

        return $row;
    }

    private function storedDraft(TeamsMode $mode, stdClass $row): NewsDraft
    {
        $scope = NewsScope::from($row->scope_kind);
        $teams = $mode === TeamsMode::TeamWorkspace
            ? DB::table('portal_announcement_teams')->useWritePdo()->where('announcement_id', $row->id)->orderBy('team_id')->pluck('team_id')->all()
            : [];

        $pinned = match ($row->pinned) {
            true, 1, '1', 't' => true,
            false, 0, '0', 'f' => false,
            default => abort(503, 'Announcement is unavailable.'),
        };

        return new NewsDraft($row->title, $row->body_markdown, $scope, $teams, (int) $row->expiry_days, $pinned);
    }

    /** @return array<string,mixed> */
    private function fields(NewsDraft $draft): array
    {
        return [
            'title' => $draft->title, 'body_markdown' => $draft->bodyMarkdown,
            'scope_kind' => $draft->scope->value, 'expiry_days' => $draft->expiryDays, 'pinned' => $draft->pinned,
        ];
    }

    private function replaceAudience(string $id, TeamsMode $mode, NewsDraft $draft): void
    {
        if ($mode !== TeamsMode::TeamWorkspace) {
            return;
        }
        DB::table('portal_announcement_teams')->where('announcement_id', $id)->delete();
        if ($draft->teamIds !== []) {
            DB::table('portal_announcement_teams')->insert(array_map(fn (string $teamId): array => ['announcement_id' => $id, 'team_id' => $teamId], $draft->teamIds));
        }
    }

    private function assertPinAvailable(TeamsMode $mode, string $id, NewsDraft $draft): void
    {
        $query = DB::table('portal_announcements as pinned')->useWritePdo()->where('pinned.id', '<>', $id)
            ->where('pinned.scope_kind', $draft->scope->value)->where('pinned.status', NewsStatus::Published->value)
            ->where('pinned.pinned', true)->where('pinned.published_at', '<=', now())->where('pinned.expires_at', '>', now());
        if ($mode === TeamsMode::TeamWorkspace && $draft->scope === NewsScope::Teams) {
            $query->whereExists(fn (Builder $targets) => $targets->selectRaw('1')->from('portal_announcement_teams as target')
                ->whereColumn('target.announcement_id', 'pinned.id')->whereIn('target.team_id', $draft->teamIds));
        }
        abort_if($query->exists(), 409, 'A pinned announcement already exists in this scope.');
    }

    private function recordEligibleRecipients(NewsWriteContext $context, NewsDraft $draft, string $id, DateTimeImmutable $published): void
    {
        $eligible = AppAdminInvariant::eligibleVerifiedAccounts()->whereIn('users.id', $this->gate->recipientUserIds($context, $draft));
        if ($draft->scope === NewsScope::Teams) {
            $eligible->whereIn('users.id', TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                ->where('team.active', true)->whereIn('membership.team_id', $draft->teamIds)->select('membership.user_id'));
        } else {
            $eligible->where(function (Builder $accounts) use ($context): void {
                $accounts->whereIn('users.id', AppAdminInvariant::eligibleConsoleAccounts()->select('users.id'));
                if ($context->mode === TeamsMode::TeamWorkspace) {
                    $accounts->orWhereIn('users.id', TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                        ->where('team.active', true)->select('membership.user_id'));
                }
            });
        }
        $eligible->select('users.id')->chunkById(250, function ($accounts) use ($id, $published): void {
            DB::table('portal_announcement_recipients')->insert($accounts->map(fn ($account): array => [
                'announcement_id' => $id, 'publish_generation' => 1, 'user_id' => $account->id, 'recorded_at' => $published,
            ])->all());
        }, 'users.id', 'id');
    }

    private function nextRevision(stdClass $row, int $expectedRevision): int
    {
        try {
            return NewsLifecycle::nextRevision((int) $row->revision, $expectedRevision);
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
        abort_unless(DB::table('portal_announcements')->where('id', $id)->where('revision', $expectedRevision)->update($fields) === 1, 409, 'Announcement changed. Reload before continuing.');
    }

    private function sameReplay(stdClass $row, int $expected, NewsWriteContext $context, NewsStatus $status): bool
    {
        $recorded = $status === NewsStatus::Published ? $row->published_revision : $row->archived_revision;

        return $expected >= 1 && $expected < NewsLifecycle::MAX_REVISION && (int) $row->revision === $expected + 1
            && (int) $recorded === $expected + 1 && $row->status === $status->value && (int) $row->publish_generation === 1
            && (int) $row->updated_by === (int) $context->actor->getKey();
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
