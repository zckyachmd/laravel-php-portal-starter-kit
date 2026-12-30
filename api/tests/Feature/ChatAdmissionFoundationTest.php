<?php

use App\Access\AccessMutationLock;
use App\Chat\Admission\ChatAdmissionDenial;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatDirectAdmission;
use App\Chat\Admission\ChatParticipantIdentity;
use App\Chat\Admission\ChatParticipantWindowRecord;
use App\Chat\Admission\ChatParticipantWindows;
use App\Chat\ChatDirectPair;
use App\Chat\ChatParticipantWindow;
use App\Chat\ChatScope;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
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
    expect(DB::table('chat_participants')->count())->toBe(0);
    setRuntimeFixture('chat', ['enabled' => true]);
    expectChatAdmissionDenied(fn () => $entry->admit($request, $identity->scope, $conversation), ChatAdmissionDenial::Unavailable);
    expect(DB::table('chat_participants')->count())->toBe(0);
});

it('starts a new exact participant at current high watermark and never returns an unproven active historical window', function (): void {
    [$conversation, $first, $second, $outside] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($outside, $conversation)), ChatAdmissionDenial::ScopeDenied);
    $initial = chatAdmissionLocked(fn (): ChatParticipantWindowRecord => $store->admitDirectLocked($first, $conversation));
    expect($initial->window->epoch)->toBe(1)->and($initial->window->joinedAfterSequence)->toBe(7)
        ->and($initial->window->lastReadSequence)->toBe(7)->and($initial->window->contains(7))->toBeFalse()
        ->and($initial->window->contains(8))->toBeTrue();
    expect(DB::table('chat_participants')->count())->toBe(1);
    $peer = chatAdmissionLocked(fn () => $store->admitDirectLocked($second, $conversation));
    expect($peer->participantId)->not->toBe($initial->participantId);
    // Existing membership can be deactivated/reactivated under the same UUID (or a user
    // loses/regains account authority). Integrity alone cannot prove continuity.
    if ($first->scope->mode === TeamsMode::TeamWorkspace) {
        DB::table('team_memberships')->where('id', $first->id)->update(['active' => false]);
        DB::table('team_memberships')->where('id', $first->id)->update(['active' => true]);
    } else {
        DB::table('users')->where('id', $first->id)->increment('access_revision', 2);
    }
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($first, $conversation)), ChatAdmissionDenial::ContinuityUnproven);
    expect(DB::table('chat_participants')->where('id', $initial->participantId)->value('epoch'))->toEqual(1);
});

it('closes exact prior epoch while unavailable and reopens only at a newer high watermark', function (): void {
    [$conversation, $identity] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    $first = chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation));
    DB::table('chat_conversations')->where('id', $conversation)->update(['archived_at' => now(), 'last_sequence' => 20]);
    chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1));
    chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1));
    expect(DB::table('chat_participants')->where('id', $first->participantId)->value('left_at'))->not->toBeNull();
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation)), ChatAdmissionDenial::ScopeDenied);
    DB::table('chat_conversations')->where('id', $conversation)->update(['archived_at' => null]);
    $next = chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation));
    expect($next->participantId)->toBe($first->participantId)->and($next->window->epoch)->toBe(2)
        ->and($next->window->joinedAfterSequence)->toBe(20)->and($next->window->lastReadSequence)->toBe(20)
        ->and($next->window->contains(20))->toBeFalse()->and($next->window->contains(21))->toBeTrue();
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1)), ChatAdmissionDenial::StaleEpoch);
    expect(DB::table('chat_participants')->where('id', $first->participantId)->value('left_at'))->toBeNull();
    expect(DB::table('chat_participants')->count())->toBe(1);
});

it('denies epoch exhaustion and a regressed conversation watermark without mutating the closed window', function (): void {
    [$conversation, $identity] = chatAdmissionFixture();
    $store = app(ChatParticipantWindows::class);
    $first = chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation));
    chatAdmissionLocked(fn () => $store->closeDirectLocked($identity, $conversation, 1));
    DB::table('chat_conversations')->where('id', $conversation)->update(['last_sequence' => 6]);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation)), ChatAdmissionDenial::InvalidWindow);
    DB::table('chat_conversations')->where('id', $conversation)->update(['last_sequence' => 7]);
    DB::table('chat_participants')->where('id', $first->participantId)->update(['epoch' => ChatParticipantWindow::MAX_SEQUENCE]);
    expectChatAdmissionDenied(fn () => chatAdmissionLocked(fn () => $store->admitDirectLocked($identity, $conversation)), ChatAdmissionDenial::InvalidWindow);
    expect(DB::table('chat_participants')->where('id', $first->participantId)->value('left_at'))->not->toBeNull();
});
