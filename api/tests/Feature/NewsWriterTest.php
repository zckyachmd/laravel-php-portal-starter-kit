<?php

use App\Auth\PortalSession;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\News\NewsDraft;
use App\News\NewsMutation;
use App\News\NewsScope;
use App\News\NewsWriteContext;
use App\News\NewsWriteGate;
use App\News\NewsWriter;
use Illuminate\Database\Query\Builder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

/** Only the test constructs this gate. It is never registered with the application container. */
final class SyntheticNewsWriterGate implements NewsWriteGate
{
    public bool $allowed = true;

    public bool $scopeAllowed = true;

    /** @param list<int> $candidateIds */
    public function __construct(
        private readonly User $actor,
        private readonly array $candidateIds,
        private readonly ?string $ownTeam = null,
    ) {}

    public function authorize(Request $request, NewsMutation $action, int $expectedPolicyVersion): NewsWriteContext
    {
        abort_unless($this->allowed, 403);
        abort_unless($expectedPolicyVersion === 1, 409);
        expect(DB::transactionLevel())->toBeGreaterThan(0);

        return new NewsWriteContext($this->actor, ProductProfile::TEAMS_MODE, $this->ownTeam);
    }

    public function assertScope(NewsWriteContext $context, NewsDraft $draft, NewsMutation $action): void
    {
        abort_unless($this->scopeAllowed, 403);
    }

    public function recipientUserIds(NewsWriteContext $context, NewsDraft $draft): Builder
    {
        return DB::table('users')->whereIn('id', $this->candidateIds)->select('id');
    }
}

function syntheticNewsConsoleAccount(): User
{
    $user = User::factory()->create();
    $user->givePermissionTo(PortalSession::ENTRY_PERMISSION);

    return $user;
}

function syntheticNewsDraft(NewsScope $scope = NewsScope::Global, array $teams = [], bool $pinned = false, string $body = 'Initial announcement'): NewsDraft
{
    return new NewsDraft('Synthetic announcement', $body, $scope, $teams, 30, $pinned);
}

function syntheticNewsTeam(User $member): string
{
    $id = (string) Str::uuid7();
    DB::table('teams')->insert(['id' => $id, 'name' => 'Synthetic team', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_memberships')->insert(['id' => (string) Str::uuid7(), 'team_id' => $id, 'user_id' => $member->id, 'active' => true, 'team_admin' => true, 'created_at' => now(), 'updated_at' => now()]);

    return $id;
}

test('production writer refuses an unregistered disabled News runtime', function () {
    $request = Request::create('/synthetic-only');
    expect(fn () => app(NewsWriter::class)->create($request, syntheticNewsDraft(), 1))->toThrow(HttpException::class);
    expect(DB::table('portal_announcements')->count())->toBe(0);
});

test('synthetic publish snapshots only admitted verified eligible recipients and is idempotent', function () {
    $actor = syntheticNewsConsoleAccount();
    $recipient = syntheticNewsConsoleAccount();
    $unverified = User::factory()->unverified()->create();
    $unadmitted = User::factory()->create();
    $disabled = syntheticNewsConsoleAccount();
    DB::table('users')->where('id', $disabled->id)->update(['deactivated_at' => now()]);
    $gate = new SyntheticNewsWriterGate($actor, [$recipient->id, $recipient->id, $unverified->id, $unadmitted->id, $disabled->id]);
    $writer = new NewsWriter($gate);
    $request = Request::create('/synthetic-only');
    $draft = $writer->create($request, syntheticNewsDraft(), 1);
    expect($draft['revision'])->toBe(1)->and(DB::table('portal_announcement_recipients')->count())->toBe(0);
    $published = $writer->publish($request, $draft['id'], 1, 1);
    expect($published['status'])->toBe('published')->and($published['revision'])->toBe(2)
        ->and($published['publish_generation'])->toBe(1)->and(DB::table('portal_announcement_recipients')->count())->toBe(1)
        ->and(DB::table('portal_announcement_recipients')->pluck('user_id')->all())->toBe([$recipient->id]);
    expect($writer->publish($request, $draft['id'], 1, 1))->toBe($published);
    $edited = $writer->update($request, $draft['id'], 2, syntheticNewsDraft(body: 'Edited text'), 1);
    expect(DB::table('portal_announcement_recipients')->count())->toBe(1)->and($edited['revision'])->toBe(3);
    expect(fn () => $writer->publish($request, $draft['id'], 2, 1))->toThrow(HttpException::class);
    $archived = $writer->archive($request, $draft['id'], 3, 1);
    expect($archived['status'])->toBe('archived')->and($archived['revision'])->toBe(4);
    expect($writer->archive($request, $draft['id'], 3, 1))->toBe($archived);
    expect(fn () => $writer->update($request, $draft['id'], 4, syntheticNewsDraft(), 1))->toThrow(HttpException::class);
    expect(DB::table('portal_announcement_recipients')->count())->toBe(1);
});

test('synthetic writer checks policy and authority again and commits no denied mutation', function () {
    $actor = syntheticNewsConsoleAccount();
    $gate = new SyntheticNewsWriterGate($actor, [$actor->id]);
    $writer = new NewsWriter($gate);
    $request = Request::create('/synthetic-only');
    $draft = $writer->create($request, syntheticNewsDraft(), 1);
    expect(fn () => $writer->publish($request, $draft['id'], 1, 2))->toThrow(HttpException::class);
    $gate->allowed = false;
    expect(fn () => $writer->publish($request, $draft['id'], 1, 1))->toThrow(HttpException::class);
    $gate->allowed = true;
    $gate->scopeAllowed = false;
    expect(fn () => $writer->publish($request, $draft['id'], 1, 1))->toThrow(HttpException::class);
    expect(DB::table('portal_announcements')->where('id', $draft['id'])->value('status'))->toBe('draft')
        ->and(DB::table('portal_announcement_recipients')->count())->toBe(0);
});

test('synthetic writer enforces pin cap and leaves conflicting draft unchanged', function () {
    $actor = syntheticNewsConsoleAccount();
    $writer = new NewsWriter(new SyntheticNewsWriterGate($actor, [$actor->id]));
    $request = Request::create('/synthetic-only');
    $first = $writer->create($request, syntheticNewsDraft(pinned: true), 1);
    $second = $writer->create($request, syntheticNewsDraft(pinned: true), 1);
    $writer->publish($request, $first['id'], 1, 1);
    expect(fn () => $writer->publish($request, $second['id'], 1, 1))->toThrow(HttpException::class);
    expect(DB::table('portal_announcements')->where('id', $second['id'])->value('status'))->toBe('draft');
    $writer->archive($request, $first['id'], 2, 1);
    expect($writer->publish($request, $second['id'], 1, 1)['status'])->toBe('published');
});

test('team target snapshot dedupes overlapping memberships and forbids a foreign scope', function () {
    if (ProductProfile::TEAMS_MODE !== TeamsMode::TeamWorkspace) {
        $actor = syntheticNewsConsoleAccount();
        $writer = new NewsWriter(new SyntheticNewsWriterGate($actor, [$actor->id]));
        expect(fn () => $writer->create(Request::create('/synthetic-only'), syntheticNewsDraft(NewsScope::Teams, [(string) Str::uuid7()]), 1))->toThrow(HttpException::class);
        expect(DB::table('portal_announcements')->count())->toBe(0);

        return;
    }
    $actor = syntheticNewsConsoleAccount();
    $member = User::factory()->create();
    $foreign = User::factory()->create();
    $teamA = syntheticNewsTeam($member);
    $teamB = syntheticNewsTeam($member);
    $teamC = syntheticNewsTeam($foreign);
    $request = Request::create('/synthetic-only');
    $writer = new NewsWriter(new SyntheticNewsWriterGate($actor, [$member->id, $foreign->id]));
    $draft = $writer->create($request, syntheticNewsDraft(NewsScope::Teams, [$teamA, $teamB]), 1);
    $published = $writer->publish($request, $draft['id'], 1, 1);
    expect($published['status'])->toBe('published')->and(DB::table('portal_announcement_recipients')->count())->toBe(1)
        ->and(DB::table('portal_announcement_recipients')->pluck('user_id')->all())->toBe([$member->id]);
    expect(fn () => $writer->update($request, $draft['id'], 2, syntheticNewsDraft(NewsScope::Teams, [$teamC]), 1))->toThrow(HttpException::class);
    $ownWriter = new NewsWriter(new SyntheticNewsWriterGate($member, [$member->id], $teamA));
    expect(fn () => $ownWriter->create($request, syntheticNewsDraft(NewsScope::Teams, [$teamC]), 1))->toThrow(HttpException::class);
    expect(fn () => $ownWriter->archive($request, $draft['id'], 2, 1))->toThrow(HttpException::class);
    expect($ownWriter->create($request, syntheticNewsDraft(NewsScope::Teams, [$teamA]), 1)['status'])->toBe('draft');
});
