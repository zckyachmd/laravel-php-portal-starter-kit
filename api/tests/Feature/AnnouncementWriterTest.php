<?php

use App\Enums\Announcements\AnnouncementMutation;
use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Announcements\AnnouncementPin;
use App\Services\Announcements\AnnouncementWriteGate;
use App\Services\Announcements\AnnouncementWriter;
use App\Services\Auth\PortalSession;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Query\Builder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

/** Only the test constructs this gate. It is never registered with the application container. */
final class SyntheticAnnouncementWriterGate implements AnnouncementWriteGate
{
    public bool $allowed = true;

    public bool $scopeAllowed = true;

    /** @param list<int> $candidateIds */
    public function __construct(
        private readonly User $actor,
        private readonly array $candidateIds,
        private readonly ?string $ownTeam = null,
    ) {}

    public function authorize(Request $request, AnnouncementMutation $action, int $expectedPolicyVersion): AnnouncementWriteContext
    {
        abort_unless($this->allowed, 403);
        abort_unless($expectedPolicyVersion === 1, 409);
        expect(DB::transactionLevel())->toBeGreaterThan(0);

        return new AnnouncementWriteContext($this->actor, ProductProfile::teamsMode(), $this->ownTeam);
    }

    public function assertScope(AnnouncementWriteContext $context, AnnouncementDraft $draft, AnnouncementMutation $action): void
    {
        abort_unless($this->scopeAllowed, 403);
    }

    public function recipientUserIds(AnnouncementWriteContext $context, AnnouncementDraft $draft): Builder
    {
        return DB::table('users')->whereIn('id', $this->candidateIds)->select('id');
    }
}

function syntheticAnnouncementConsoleAccount(): User
{
    $user = User::factory()->create();
    $user->givePermissionTo(PortalSession::ENTRY_PERMISSION);

    return $user;
}

function syntheticAnnouncementDraft(AnnouncementScope $scope = AnnouncementScope::Global, array $teams = [], bool $pinned = false, string $body = 'Initial announcement'): AnnouncementDraft
{
    return new AnnouncementDraft('Synthetic announcement', $body, $scope, $teams, 30, $pinned);
}

function syntheticAnnouncementTeam(User $member): string
{
    $id = (string) Str::uuid7();
    DB::table('teams')->insert(['id' => $id, 'name' => 'Synthetic team', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_memberships')->insert(['id' => (string) Str::uuid7(), 'team_id' => $id, 'user_id' => $member->id, 'active' => true, 'team_admin' => true, 'created_at' => now(), 'updated_at' => now()]);

    return $id;
}

test('production writer refuses an unregistered disabled News runtime', function () {
    $request = Request::create('/synthetic-only');
    expect(fn () => app(AnnouncementWriter::class)->create($request, syntheticAnnouncementDraft(), 1))->toThrow(HttpException::class);
    expect(DB::table('announcements')->count())->toBe(0);
});

test('synthetic publish snapshots only admitted verified eligible recipients and is idempotent', function () {
    $actor = syntheticAnnouncementConsoleAccount();
    $recipient = syntheticAnnouncementConsoleAccount();
    $unverified = User::factory()->unverified()->create();
    $unadmitted = User::factory()->create();
    $disabled = syntheticAnnouncementConsoleAccount();
    DB::table('users')->where('id', $disabled->id)->update(['deactivated_at' => now()]);
    $gate = new SyntheticAnnouncementWriterGate($actor, [$recipient->id, $recipient->id, $unverified->id, $unadmitted->id, $disabled->id]);
    $writer = new AnnouncementWriter($gate);
    $request = Request::create('/synthetic-only');
    $draft = $writer->create($request, syntheticAnnouncementDraft(), 1);
    expect($draft['revision'])->toBe(1)->and(DB::table('announcement_recipients')->count())->toBe(0);
    $published = $writer->publish($request, $draft['id'], 1, 1);
    expect($published['status'])->toBe('published')->and($published['revision'])->toBe(2)
        ->and($published['publish_generation'])->toBe(1)->and(DB::table('announcement_recipients')->count())->toBe(1)
        ->and(DB::table('announcement_recipients')->pluck('user_id')->all())->toBe([$recipient->id]);
    expect($writer->publish($request, $draft['id'], 1, 1))->toBe($published);
    $edited = $writer->update($request, $draft['id'], 2, syntheticAnnouncementDraft(body: 'Edited text'), 1);
    expect(DB::table('announcement_recipients')->count())->toBe(1)->and($edited['revision'])->toBe(3);
    expect(fn () => $writer->publish($request, $draft['id'], 2, 1))->toThrow(HttpException::class);
    $archived = $writer->archive($request, $draft['id'], 3, 1);
    expect($archived['status'])->toBe('archived')->and($archived['revision'])->toBe(4);
    expect($writer->archive($request, $draft['id'], 3, 1))->toBe($archived);
    expect(fn () => $writer->update($request, $draft['id'], 4, syntheticAnnouncementDraft(), 1))->toThrow(HttpException::class);
    expect(DB::table('announcement_recipients')->count())->toBe(1);
});

test('synthetic writer checks policy and authority again and commits no denied mutation', function () {
    $actor = syntheticAnnouncementConsoleAccount();
    $gate = new SyntheticAnnouncementWriterGate($actor, [$actor->id]);
    $writer = new AnnouncementWriter($gate);
    $request = Request::create('/synthetic-only');
    $draft = $writer->create($request, syntheticAnnouncementDraft(), 1);
    expect(fn () => $writer->publish($request, $draft['id'], 1, 2))->toThrow(HttpException::class);
    $gate->allowed = false;
    expect(fn () => $writer->publish($request, $draft['id'], 1, 1))->toThrow(HttpException::class);
    $gate->allowed = true;
    $gate->scopeAllowed = false;
    expect(fn () => $writer->publish($request, $draft['id'], 1, 1))->toThrow(HttpException::class);
    expect(DB::table('announcements')->where('id', $draft['id'])->value('status'))->toBe('draft')
        ->and(DB::table('announcement_recipients')->count())->toBe(0);
});

test('synthetic writer enforces pin cap and leaves conflicting draft unchanged', function () {
    $actor = syntheticAnnouncementConsoleAccount();
    $writer = new AnnouncementWriter(new SyntheticAnnouncementWriterGate($actor, [$actor->id]));
    $request = Request::create('/synthetic-only');
    $first = $writer->create($request, syntheticAnnouncementDraft(pinned: true), 1);
    $second = $writer->create($request, syntheticAnnouncementDraft(pinned: true), 1);
    $writer->publish($request, $first['id'], 1, 1);
    expect(fn () => $writer->publish($request, $second['id'], 1, 1))->toThrow(HttpException::class);
    expect(DB::table('announcements')->where('id', $second['id'])->value('status'))->toBe('draft');
    $writer->archive($request, $first['id'], 2, 1);
    expect($writer->publish($request, $second['id'], 1, 1)['status'])->toBe('published');
});

test('team target snapshot dedupes overlapping memberships and forbids a foreign scope', function () {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $actor = syntheticAnnouncementConsoleAccount();
        $writer = new AnnouncementWriter(new SyntheticAnnouncementWriterGate($actor, [$actor->id]));
        expect(fn () => $writer->create(Request::create('/synthetic-only'), syntheticAnnouncementDraft(AnnouncementScope::Teams, [(string) Str::uuid7()]), 1))->toThrow(HttpException::class);
        expect(DB::table('announcements')->count())->toBe(0);

        return;
    }
    $actor = syntheticAnnouncementConsoleAccount();
    $member = User::factory()->create();
    $foreign = User::factory()->create();
    $teamA = syntheticAnnouncementTeam($member);
    $teamB = syntheticAnnouncementTeam($member);
    $teamC = syntheticAnnouncementTeam($foreign);
    $request = Request::create('/synthetic-only');
    $writer = new AnnouncementWriter(new SyntheticAnnouncementWriterGate($actor, [$member->id, $foreign->id]));
    $draft = $writer->create($request, syntheticAnnouncementDraft(AnnouncementScope::Teams, [$teamA, $teamB]), 1);
    $published = $writer->publish($request, $draft['id'], 1, 1);
    expect($published['status'])->toBe('published')->and(DB::table('announcement_recipients')->count())->toBe(1)
        ->and(DB::table('announcement_recipients')->pluck('user_id')->all())->toBe([$member->id]);
    expect(fn () => $writer->update($request, $draft['id'], 2, syntheticAnnouncementDraft(AnnouncementScope::Teams, [$teamC]), 1))->toThrow(HttpException::class);
    $ownWriter = new AnnouncementWriter(new SyntheticAnnouncementWriterGate($member, [$member->id], $teamA));
    expect(fn () => $ownWriter->create($request, syntheticAnnouncementDraft(AnnouncementScope::Teams, [$teamC]), 1))->toThrow(HttpException::class);
    expect(fn () => $ownWriter->archive($request, $draft['id'], 2, 1))->toThrow(HttpException::class);
    expect($ownWriter->create($request, syntheticAnnouncementDraft(AnnouncementScope::Teams, [$teamA]), 1)['status'])->toBe('draft');
});

test('timed pin expires at its precise boundary without reviving on ordinary edits', function () {
    $actor = syntheticAnnouncementConsoleAccount();
    $writer = new AnnouncementWriter(new SyntheticAnnouncementWriterGate($actor, [$actor->id]));
    $request = Request::create('/synthetic-only');
    $this->freezeSecond();
    $end = now()->addMinute()->utc()->toIso8601String();
    $draft = new AnnouncementDraft('Timed', 'Body', AnnouncementScope::Global, [], 30, true, $end, true);
    $first = $writer->create($request, $draft, 1);
    $second = $writer->create($request, syntheticAnnouncementDraft(pinned: true), 1);
    $writer->publish($request, $first['id'], 1, 1);
    expect(fn () => $writer->publish($request, $second['id'], 1, 1))->toThrow(HttpException::class);
    $this->travel(1)->minute();
    expect($writer->publish($request, $second['id'], 1, 1)['status'])->toBe('published');
    expect($writer->update($request, $first['id'], 2, syntheticAnnouncementDraft(pinned: true, body: 'updated'), 1)['revision'])->toBe(3);
    expect(AnnouncementPin::output(DB::table('announcements')->where('id', $first['id'])->value('pinned_until')))->toBe($end);
    expect(fn () => $writer->create($request, new AnnouncementDraft('Expired', 'Body', AnnouncementScope::Global, [], 30, true, $end, true), 1))->toThrow(HttpException::class);
    expect(fn () => $writer->create($request, new AnnouncementDraft('Too long', 'Body', AnnouncementScope::Global, [], 1, true, now()->addDays(2)->utc()->toIso8601String(), true), 1))->toThrow(HttpException::class);
});
