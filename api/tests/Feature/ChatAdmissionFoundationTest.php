<?php

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatDirectAdmission;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Installation\InstallationProfile;
use App\Services\Teams\TeamMembershipService;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatDirectPair;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/** Synthetic store fixture, not a provisioned runtime Chat role or enabled policy. */
function chatAdmissionFixture(int $high = 7): array
{
    $mode = app(InstallationProfile::class)->verifyMarker();
    $one = User::factory()->create();
    $two = User::factory()->create();
    $other = User::factory()->create();
    $teamMode = $mode === TeamsMode::TeamWorkspace;
    $team = $teamMode ? Team::create(['name' => 'Synthetic admission team', 'description' => 'Fixture']) : null;
    $scope = ChatScope::forMode($mode, $team?->id);
    $ids = [];
    foreach ([$one, $two, $other] as $user) {
        $ids[] = $teamMode
            ? (string) TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false])->id
            : (string) $user->id;
    }
    [$first, $second] = ChatDirectPair::canonical($scope, $ids[0], $ids[1]);
    $id = (string) Str::uuid7();
    $pair = $teamMode
        ? ['team_id' => $team->id, 'created_by_membership_id' => $ids[0], 'direct_first_membership_id' => $first, 'direct_second_membership_id' => $second]
        : ['created_by_user_id' => $ids[0], 'direct_first_user_id' => $first, 'direct_second_user_id' => $second];
    DB::table('chat_conversations')->insert([
        ...$pair, 'id' => $id, 'kind' => 'direct', 'last_sequence' => $high, 'created_at' => now(), 'updated_at' => now(),
    ]);

    return [$id, new ChatParticipantIdentity($scope, $ids[0]), new ChatParticipantIdentity($scope, $ids[1]), new ChatParticipantIdentity($scope, $ids[2])];
}

function chatAdmissionLocked(Closure $operation): mixed
{
    return DB::transaction(function () use ($operation): mixed {
        AccessMutationLock::acquire();

        return $operation();
    });
}

function expectChatAdmissionDenied(Closure $operation, ChatAdmissionDenial $reason): void
{
    try {
        $operation();
        test()->fail('Expected typed admission denial.');
    } catch (ChatAdmissionDenied $denied) {
        expect($denied->reason)->toBe($reason)->and($denied->getMessage())->toBe('Chat admission unavailable.');
    }
}

it('denies real entry when Chat is off or raw enabled flag is not approved', function (): void {
    [$conversation, $identity] = chatAdmissionFixture();
    $entry = app(ChatDirectAdmission::class);
    $request = Request::create('/synthetic-internal-chat-admission', 'POST');
    expectChatAdmissionDenied(fn () => $entry->admit($request, $identity->scope, $conversation), ChatAdmissionDenial::Unavailable);
    expectChatAdmissionDenied(fn () => $entry->current($request, $identity->scope, $conversation, 1), ChatAdmissionDenial::Unavailable);
    expectChatAdmissionDenied(fn () => $entry->readmit($request, $identity->scope, $conversation, 1), ChatAdmissionDenial::Unavailable);
    expect(DB::table('chat_conversation_participants')->count())->toBe(0);
    setRuntimeFixture('chat', ['enabled' => true]);
    expectChatAdmissionDenied(fn () => $entry->admit($request, $identity->scope, $conversation), ChatAdmissionDenial::Unavailable);
    expect(DB::table('chat_conversation_participants')->count())->toBe(0);
});

/** Derive fixture account from exact membership, never from an unrelated account selector. */
function chatAdmissionFixtureUser(ChatParticipantIdentity $identity): User
{
    $id = $identity->scope->mode === TeamsMode::TeamWorkspace
        ? DB::table('team_memberships')->where('id', $identity->id)->where('team_id', $identity->scope->teamId)->value('user_id')
        : $identity->id;

    return User::query()->findOrFail($id);
}

it('starts exact participants at high watermark, preserves only continuous generations and rejects same-UUID regrant', function (): void {
    [$conversation, $first, $second, $outside] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($outside, $conversation)), ChatAdmissionDenial::ScopeDenied);
    $initial = chatAdmissionLocked(fn (): ChatParticipantWindowRecord => $store->admitDirectLocked($first, $conversation));
    expect($initial->window->epoch)->toBe(1)->and($initial->window->joinedAfterSequence)->toBe(7)
        ->and($initial->window->lastReadSequence)->toBe(7)->and($initial->window->contains(7))->toBeFalse()
        ->and($initial->window->contains(8))->toBeTrue();
    $same = chatAdmissionLocked(fn () => $store->admitDirectLocked($first, $conversation));
    $current = chatAdmissionLocked(fn () => $store->currentDirectLocked($first, $conversation, 1));
    expect($same->participantId)->toBe($initial->participantId)->and($current->window->epoch)->toBe(1);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->readmitDirectLocked($first, $conversation, 1)), ChatAdmissionDenial::ReadmissionNotNeeded);
    expect(DB::table('chat_conversation_participants')->count())->toBe(1);
    $peer = chatAdmissionLocked(fn () => $store->admitDirectLocked($second, $conversation));
    expect($peer->participantId)->not->toBe($initial->participantId);
    $user = chatAdmissionFixtureUser($first);
    $before = ChatAdmissionSnapshot::fromRow(DB::table('chat_conversation_participants')->where('id', $initial->participantId)->first());
    if ($first->scope->mode === TeamsMode::TeamWorkspace) {
        // Exercise actual remove/grant service. Same membership UUID, new access generation.
        $memberships = app(TeamMembershipService::class);
        $role = TeamRole::create(['team_id' => $first->scope->teamId, 'name' => 'Synthetic continuity member', 'description' => '', 'active' => true]);
        chatAdmissionLocked(function () use ($memberships, $first): void {
            $team = $memberships->lockTeam($first->scope->teamId);
            $memberships->removeLocked($team, TeamMembership::query()->findOrFail($first->id));
        });
        expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->currentDirectLocked($first, $conversation, 1)), ChatAdmissionDenial::ScopeDenied);
        $regranted = chatAdmissionLocked(fn () => $memberships->grantLocked($memberships->lockTeam($first->scope->teamId), $user, [(string) $role->id]));
        expect((string) $regranted->id)->toBe($first->id);
    } else {
        // Synthetic conservative generation bump represents account/role authority loss and regrant.
        chatAdmissionLocked(fn () => DB::table('users')->where('id', $user->id)->increment('access_revision', 2));
    }
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($first, $conversation)), ChatAdmissionDenial::ContinuityUnproven);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->currentDirectLocked($first, $conversation, 1)), ChatAdmissionDenial::ContinuityUnproven);
    $persisted = DB::table('chat_conversation_participants')->where('id', $initial->participantId)->first();
    expect($before->matches(ChatAdmissionSnapshot::fromRow($persisted)))->toBeTrue()->and((int) $persisted->epoch)->toBe(1);
    expect(chatAdmissionLocked(fn () => $store->currentDirectLocked($second, $conversation, 1))->participantId)->toBe($peer->participantId);
    DB::table('chat_conversations')->where('id', $conversation)->update(['last_sequence' => 16]);
    $next = chatAdmissionLocked(fn () => $store->readmitDirectLocked($first, $conversation, 1));
    expect($next->participantId)->toBe($initial->participantId)->and($next->window->epoch)->toBe(2)
        ->and($next->window->joinedAfterSequence)->toBe(16)->and($next->window->lastReadSequence)->toBe(16)
        ->and($next->window->contains(16))->toBeFalse();
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->currentDirectLocked($first, $conversation, 1)), ChatAdmissionDenial::StaleEpoch);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->readmitDirectLocked($first, $conversation, 1)), ChatAdmissionDenial::StaleEpoch);
});

it('requires explicit prospective readmission after every generation change, even unrelated changes', function (): void {
    [$conversation, $identity] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    $user = chatAdmissionFixtureUser($identity);
    $record = chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation));
    $epoch = 1;
    foreach (['access_revision', 'auth_security_version', 'authentication', 'chat'] as $generation) {
        $previous = ChatAdmissionSnapshot::fromRow(DB::table('chat_conversation_participants')->where('id', $record->participantId)->first());
        chatAdmissionLocked(function () use ($generation, $user): void {
            if (in_array($generation, ['authentication', 'chat'], true)) {
                DB::table('settings_revisions')->where('domain', $generation)->increment('version');
            } else {
                DB::table('users')->where('id', $user->id)->increment($generation);
            }
        });
        expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->currentDirectLocked($identity, $conversation, $epoch)), ChatAdmissionDenial::ContinuityUnproven);
        expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation)), ChatAdmissionDenial::ContinuityUnproven);
        $stale = DB::table('chat_conversation_participants')->where('id', $record->participantId)->first();
        expect($previous->matches(ChatAdmissionSnapshot::fromRow($stale)))->toBeTrue()->and((int) $stale->epoch)->toBe($epoch);
        DB::table('chat_conversations')->where('id', $conversation)->increment('last_sequence');
        $record = chatAdmissionLocked(fn () => $store->readmitDirectLocked($identity, $conversation, $epoch));
        $epoch++;
        $after = ChatAdmissionSnapshot::fromRow(DB::table('chat_conversation_participants')->where('id', $record->participantId)->first());
        expect($after->isMonotonicFrom($previous))->toBeTrue()->and($after->matches($previous))->toBeFalse()
            ->and($record->window->epoch)->toBe($epoch)->and($record->window->joinedAfterSequence)->toBe(6 + $epoch);
    }
});

it('closes exact prior epoch while unavailable and reopens only at a newer high watermark', function (): void {
    [$conversation, $identity] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    $first = chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation));
    DB::table('chat_conversations')->where('id', $conversation)->update(['archived_at' => now(), 'last_sequence' => 20]);
    chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1));
    chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1));
    expect(DB::table('chat_conversation_participants')->where('id', $first->participantId)->value('left_at'))->not->toBeNull();
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation)), ChatAdmissionDenial::ScopeDenied);
    DB::table('chat_conversations')->where('id', $conversation)->update(['archived_at' => null]);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation)), ChatAdmissionDenial::ContinuityUnproven);
    $next = chatAdmissionLocked(fn () => $store->readmitDirectLocked($identity, $conversation, 1));
    expect($next->participantId)->toBe($first->participantId)->and($next->window->epoch)->toBe(2)
        ->and($next->window->joinedAfterSequence)->toBe(20)->and($next->window->lastReadSequence)->toBe(20)
        ->and($next->window->contains(20))->toBeFalse()->and($next->window->contains(21))->toBeTrue();
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1)), ChatAdmissionDenial::StaleEpoch);
    expect(DB::table('chat_conversation_participants')->where('id', $first->participantId)->value('left_at'))->toBeNull();
    expect(DB::table('chat_conversation_participants')->count())->toBe(1);
});

it('denies epoch exhaustion and a regressed conversation watermark without mutating the closed window', function (): void {
    [$conversation, $identity] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    $first = chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation));
    chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1));
    DB::table('chat_conversations')->where('id', $conversation)->update(['last_sequence' => 6]);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->readmitDirectLocked($identity, $conversation, 1)), ChatAdmissionDenial::InvalidWindow);
    DB::table('chat_conversations')->where('id', $conversation)->update(['last_sequence' => 7]);
    DB::table('chat_conversation_participants')->where('id', $first->participantId)->update(['epoch' => ChatParticipantWindow::MAX_SEQUENCE]);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->readmitDirectLocked($identity, $conversation, ChatParticipantWindow::MAX_SEQUENCE)), ChatAdmissionDenial::InvalidWindow);
    expect(DB::table('chat_conversation_participants')->where('id', $first->participantId)->value('left_at'))->not->toBeNull();
});

it('rejects a regressed authoritative generation instead of stamping it into a new epoch', function (): void {
    [$conversation, $identity] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    $user = chatAdmissionFixtureUser($identity);
    DB::table('users')->where('id', $user->id)->increment('access_revision');
    $record = chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation));
    DB::table('users')->where('id', $user->id)->decrement('access_revision');
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->readmitDirectLocked($identity, $conversation, 1)), ChatAdmissionDenial::InvalidWindow);
    expect(DB::table('chat_conversation_participants')->where('id', $record->participantId)->value('epoch'))->toEqual(1);
});
