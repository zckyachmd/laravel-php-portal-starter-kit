<?php

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatHistoryDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Queries\Chat\ChatDirectHistoryStore;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Direct\ChatDirectConversationCreateStore;
use App\Services\Chat\Direct\ChatDirectConversationCreator;
use App\Services\Chat\Direct\ChatDirectMessageCreateStore;
use App\Services\Chat\Direct\ChatDirectMessageReader;
use App\Services\Chat\Direct\ChatHistoryActionScope;
use App\Services\Installation\InstallationProfile;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Messaging\ChatHistoryCursor;
use App\Support\Chat\Messaging\ChatMessageLimits;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

function chatCreatorReaderLocked(Closure $work): mixed
{
    return DB::transaction(function () use ($work): mixed {
        AccessMutationLock::acquire();

        return $work();
    });
}

function chatCreatorReaderIdentities(): array
{
    $mode = app(InstallationProfile::class)->verifyMarker();
    $team = $mode === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic create/read team', 'description' => 'Fixture']) : null;
    $scope = ChatScope::forMode($mode, $team?->id);
    $identities = [];
    for ($i = 0; $i < 3; $i++) {
        $user = User::factory()->create();
        $identity = $team === null ? (string) $user->id : (string) TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false])->id;
        $identities[] = new ChatParticipantIdentity($scope, $identity);
    }

    return $identities;
}

function chatCreatorReaderAccount(ChatParticipantIdentity $identity): string
{
    return $identity->scope->mode === TeamsMode::TeamWorkspace
        ? (string) DB::table('team_memberships')->where('id', $identity->id)->where('team_id', $identity->scope->teamId)->value('user_id')
        : $identity->id;
}

function chatCreatorReaderServices(): array
{
    $windows = app(ChatParticipantWindows::class);
    $conversations = app(ChatDirectConversationQuery::class);
    $ring = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'chat-test-v1', ['chat-test-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
    $store = new ChatDirectHistoryStore($windows, $conversations, $ring);

    return [app(ChatDirectConversationCreateStore::class), $store, new ChatDirectMessageCreateStore($windows, $conversations, $ring), new ChatDirectMessageReader(app(ChatCurrentAuthority::class), $store, app(ChatHistoryActionScope::class))];
}

function expectChatCreatorAdmission(Closure $work, ChatAdmissionDenial $reason): void
{
    try {
        $work();
        test()->fail('Expected admission denial.');
    } catch (ChatAdmissionDenied $denied) {
        expect($denied->reason)->toBe($reason);
    }
}

function expectChatCreatorHistory(Closure $work, ChatHistoryDenial $reason): void
{
    try {
        $work();
        test()->fail('Expected history denial.');
    } catch (ChatHistoryDenied $denied) {
        expect($denied->reason)->toBe($reason);
    }
}

it('denies actual creator and reader while Chat is off without creating any content or pair', function (): void {
    [$actor, $peer] = chatCreatorReaderIdentities();
    [, , , $reader] = chatCreatorReaderServices();
    $request = Request::create('/synthetic-chat', 'POST');
    $creator = app(ChatDirectConversationCreator::class);
    expectChatCreatorAdmission(fn () => $creator->create($request, $actor->scope, $peer->id), ChatAdmissionDenial::Unavailable);
    expectChatCreatorAdmission(fn () => $reader->read($request, $actor->scope, (string) Str::uuid7(), 1), ChatAdmissionDenial::Unavailable);
    expect(DB::table('chat_conversations')->count())->toBe(0)->and(DB::table('chat_conversation_participants')->count())->toBe(0)->and(DB::table('chat_conversation_messages')->count())->toBe(0);
});

it('creates one canonical pair and both prospective windows, denies self and cross-scope, and idempotently resolves existing current pair', function (): void {
    [$actor, $peer] = chatCreatorReaderIdentities();
    [$creator] = chatCreatorReaderServices();
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $actor)), ChatAdmissionDenial::ScopeDenied);
    $wrongScope = $actor->scope->mode === TeamsMode::TeamWorkspace ? ChatScope::forMode(TeamsMode::SingleWorkspace, null) : ChatScope::forMode(TeamsMode::TeamWorkspace, (string) Str::uuid7());
    $wrong = new ChatParticipantIdentity($wrongScope, $wrongScope->mode === TeamsMode::TeamWorkspace ? (string) Str::uuid7() : (string) Str::uuid7());
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $wrong)), ChatAdmissionDenial::ScopeDenied);
    $new = chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer));
    $existing = chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer));
    $reverse = chatCreatorReaderLocked(fn () => $creator->createLocked($peer, $actor));
    expect($new->created)->toBeTrue()->and($new->epoch)->toBe(1)->and($existing->created)->toBeFalse()->and($existing->participantId)->toBe($new->participantId)
        ->and($reverse->conversationId)->toBe($new->conversationId)->and($reverse->participantId)->not->toBe($new->participantId);
    expect(DB::table('chat_conversations')->count())->toBe(1)->and(DB::table('chat_conversation_participants')->where('conversation_id', $new->conversationId)->where('epoch', 1)->where('joined_after_sequence', 0)->where('last_read_sequence', 0)->count())->toBe(2);
    expect(DB::table('chat_conversation_messages')->count())->toBe(0);
});

it('never resurrects a stale existing pair, and rolls back a new pair if the peer cannot be admitted', function (): void {
    [$actor, $peer, $other] = chatCreatorReaderIdentities();
    [$creator] = chatCreatorReaderServices();
    $pair = chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer));
    chatCreatorReaderLocked(fn () => DB::table('users')->where('id', chatCreatorReaderAccount($peer))->increment('access_revision'));
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer)), ChatAdmissionDenial::ContinuityUnproven);
    expect(DB::table('chat_conversation_participants')->where('conversation_id', $pair->conversationId)->where('epoch', 1)->count())->toBe(2);
    DB::table('chat_conversations')->where('id', $pair->conversationId)->update(['archived_at' => now()]);
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer)), ChatAdmissionDenial::ScopeDenied);
    DB::table('users')->where('id', chatCreatorReaderAccount($other))->update(['deactivated_at' => now()]);
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $other)), ChatAdmissionDenial::ScopeDenied);
    expect(DB::table('chat_conversations')->count())->toBe(1)->and(DB::table('chat_conversation_participants')->count())->toBe(2);
});

it('returns only scoped decrypted current-window pages with bound older cursor and no ciphertext or key metadata', function (): void {
    [$actor, $peer, $outside] = chatCreatorReaderIdentities();
    [$creator, $reader, $writer] = chatCreatorReaderServices();
    $pair = chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer));
    $limits = new ChatMessageLimits(256, 60, 30, 7);
    for ($i = 1; $i <= 4; $i++) {
        $sender = $i === 4 ? $peer : $actor;
        chatCreatorReaderLocked(fn () => $writer->createLocked($sender, $pair->conversationId, 1, 1, (string) Str::uuid7(now()), 'Synthetic authorized '.$i, $limits));
    }
    $page = chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 2));
    expect(array_column($page->messages(), 'sequence'))->toBe([3, 4])->and(array_column($page->messages(), 'body'))->toBe(['Synthetic authorized 3', 'Synthetic authorized 4'])
        ->and(array_column($page->messages(), 'own'))->toBe([true, false])->and($page->nextCursor?->beforeSequence)->toBe(3);
    foreach ($page->messages() as $message) {
        expect(array_keys($message))->not->toContain('encrypted_body', 'body_key_version', 'user_id');
    }
    expect($page->__debugInfo())->toBe(['count' => 2, 'has_older' => true]);
    expect(fn () => serialize($page))->toThrow(ChatHistoryDenied::class);
    $older = chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, $page->nextCursor, 2));
    expect(array_column($older->messages(), 'sequence'))->toBe([1, 2])->and($older->nextCursor)->toBeNull();
    $wrong = new ChatHistoryCursor($pair->conversationId, (string) Str::uuid7(), 1, 3);
    expectChatCreatorHistory(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, $wrong, 2)), ChatHistoryDenial::InvalidCursor);
    expectChatCreatorHistory(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 26)), ChatHistoryDenial::InvalidPage);
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($outside, $pair->conversationId, 1, null, 2)), ChatAdmissionDenial::ScopeDenied);
});

it('seals stale history after re-admission and never accepts an old epoch cursor', function (): void {
    [$actor, $peer] = chatCreatorReaderIdentities();
    [$creator, $reader, $writer] = chatCreatorReaderServices();
    $pair = chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer));
    $limits = new ChatMessageLimits(256, 60, 30, 7);
    for ($i = 1; $i <= 2; $i++) {
        chatCreatorReaderLocked(fn () => $writer->createLocked($actor, $pair->conversationId, 1, 1, (string) Str::uuid7(now()), 'Synthetic old '.$i, $limits));
    }
    $old = chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 1));
    chatCreatorReaderLocked(fn () => DB::table('users')->where('id', chatCreatorReaderAccount($actor))->increment('access_revision'));
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 1)), ChatAdmissionDenial::ContinuityUnproven);
    $windows = app(ChatParticipantWindows::class);
    $new = chatCreatorReaderLocked(fn () => $windows->readmitDirectLocked($actor, $pair->conversationId, 1));
    expect($new->window->joinedAfterSequence)->toBe(2)->and($new->window->epoch)->toBe(2);
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, $old->nextCursor, 1)), ChatAdmissionDenial::StaleEpoch);
    expectChatCreatorHistory(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 2, $old->nextCursor, 1)), ChatHistoryDenial::InvalidCursor);
    expect(chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 2, null, 25))->messages())->toBe([]);
    chatCreatorReaderLocked(fn () => $writer->createLocked($actor, $pair->conversationId, 2, 1, (string) Str::uuid7(now()), 'Synthetic new', $limits));
    $page = chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 2, null, 25));
    expect(array_column($page->messages(), 'sequence'))->toBe([3])->and(array_column($page->messages(), 'body'))->toBe(['Synthetic new']);
    // Continuously eligible peer can still decrypt old messages using recorded original author epoch.
    $peerPage = chatCreatorReaderLocked(fn () => $reader->readLocked($peer, $pair->conversationId, 1, null, 25));
    expect(array_column($peerPage->messages(), 'body'))->toBe(['Synthetic old 1', 'Synthetic old 2', 'Synthetic new']);
});

it('omits expired rows, projects tombstones without body and fails the whole page on corrupted ciphertext', function (): void {
    [$actor, $peer] = chatCreatorReaderIdentities();
    [$creator, $reader, $writer] = chatCreatorReaderServices();
    $pair = chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer));
    $limits = new ChatMessageLimits(256, 60, 30, 7);
    $receipts = [];
    for ($i = 1; $i <= 3; $i++) {
        $receipts[] = chatCreatorReaderLocked(fn () => $writer->createLocked($actor, $pair->conversationId, 1, 1, (string) Str::uuid7(now()), 'Synthetic body '.$i, $limits));
    }
    DB::table('chat_conversation_messages')->where('id', $receipts[0]->messageId)->update(['created_at' => now()->subDays(2), 'expires_at' => now()->subDay()]);
    DB::table('chat_conversation_messages')->where('id', $receipts[1]->messageId)->update(['version' => 2, 'state' => 'deleted', 'encrypted_body' => null, 'body_key_version' => null, 'deleted_at' => now()]);
    $page = chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 25));
    expect(array_column($page->messages(), 'sequence'))->toBe([2, 3])->and($page->messages()[0]['state'])->toBe('deleted')->and(array_key_exists('body', $page->messages()[0]))->toBeFalse()
        ->and($page->messages()[1]['body'])->toBe('Synthetic body 3');
    DB::table('chat_conversation_messages')->where('id', $receipts[2]->messageId)->update(['encrypted_body' => 'invalid-synthetic-ciphertext']);
    expectChatCreatorHistory(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 25)), ChatHistoryDenial::Unavailable);
});

it('does not project or decrypt an out-of-pair author row even if a malformed fixture satisfies relational scope FKs', function (): void {
    [$actor, $peer, $outside] = chatCreatorReaderIdentities();
    [$creator, $reader, $writer] = chatCreatorReaderServices();
    $pair = chatCreatorReaderLocked(fn () => $creator->createLocked($actor, $peer));
    $limits = new ChatMessageLimits(256, 60, 30, 7);
    chatCreatorReaderLocked(fn () => $writer->createLocked($actor, $pair->conversationId, 1, 1, (string) Str::uuid7(now()), 'Synthetic allowed', $limits));
    $outsideParticipant = (string) Str::uuid7();
    $scope = $outside->scope->mode === TeamsMode::TeamWorkspace
        ? ['team_id' => $outside->scope->teamId, 'membership_id' => $outside->id]
        : ['user_id' => $outside->id];
    // Deliberately malformed fixture: DB relationship alone is not pair authorization.
    DB::table('chat_conversation_participants')->insert([
        ...$scope, 'id' => $outsideParticipant, 'conversation_id' => $pair->conversationId,
        'admitted_access_revision' => 1, 'admitted_auth_policy_version' => 1, 'admitted_chat_policy_version' => 1, 'admitted_security_version' => 0,
        'joined_at' => now(),
    ]);
    DB::table('chat_conversation_messages')->insert([
        'id' => (string) Str::uuid7(), 'conversation_id' => $pair->conversationId, 'author_participant_id' => $outsideParticipant,
        'author_epoch' => 1, 'client_operation_id' => (string) Str::uuid7(), 'sequence' => 2, 'state' => 'active',
        'encrypted_body' => 'invalid-outside-synthetic', 'body_key_version' => 'fixture', 'created_at' => now(), 'expires_at' => now()->addDays(7),
    ]);
    DB::table('chat_conversations')->where('id', $pair->conversationId)->update(['last_sequence' => 2]);
    $page = chatCreatorReaderLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 25));
    expect(array_column($page->messages(), 'body'))->toBe(['Synthetic allowed']);
    expectChatCreatorAdmission(fn () => chatCreatorReaderLocked(fn () => $reader->readLocked($outside, $pair->conversationId, 1, null, 25)), ChatAdmissionDenial::ScopeDenied);
});
