<?php

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Direct\ChatDirectMessageCreateStore;
use App\Services\Chat\Direct\ChatDirectMessageWriter;
use App\Services\Chat\Direct\ChatDirectRecipientAuthority;
use App\Services\Installation\InstallationProfile;
use App\Services\Settings\RuntimeSettings;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatDirectPair;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use App\Support\Chat\Messaging\ChatMessageLimits;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

function chatWriterLocked(Closure $work): mixed
{
    return DB::transaction(function () use ($work): mixed {
        AccessMutationLock::acquire();

        return $work();
    });
}

/** Synthetic identities and exact existing pair, never runtime Chat grants. */
function chatWriterIdentities(): array
{
    $mode = app(InstallationProfile::class)->verifyMarker();
    $team = $mode === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic writer team', 'description' => 'Fixture']) : null;
    $scope = ChatScope::forMode($mode, $team?->id);
    $ids = [];
    for ($i = 0; $i < 3; $i++) {
        $user = User::factory()->create();
        $id = $team === null ? (string) $user->id : (string) TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false])->id;
        $ids[] = new ChatParticipantIdentity($scope, $id);
    }

    return $ids;
}

function chatWriterConversation(ChatParticipantIdentity $author, ChatParticipantIdentity $peer): string
{
    $id = (string) Str::uuid7();
    [$first, $second] = ChatDirectPair::canonical($author->scope, $author->id, $peer->id);
    $scope = $author->scope->mode === TeamsMode::TeamWorkspace
        ? ['team_id' => $author->scope->teamId, 'created_by_membership_id' => $author->id, 'direct_first_membership_id' => $first, 'direct_second_membership_id' => $second]
        : ['created_by_user_id' => $author->id, 'direct_first_user_id' => $first, 'direct_second_user_id' => $second];
    DB::table('chat_conversations')->insert([...$scope, 'id' => $id, 'kind' => 'direct', 'created_at' => now(), 'updated_at' => now()]);
    $windows = app(ChatParticipantWindows::class);
    chatWriterLocked(function () use ($windows, $author, $peer, $id): void {
        $windows->admitDirectLocked($author, $id);
        $windows->admitDirectLocked($peer, $id);
    });

    return $id;
}

function chatWriterFixture(): array
{
    $ring = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'chat-test-v1', ['chat-test-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
    $windows = app(ChatParticipantWindows::class);
    $conversations = app(ChatDirectConversationQuery::class);
    $store = new ChatDirectMessageCreateStore($windows, $conversations, $ring);
    $writer = new ChatDirectMessageWriter(app(ChatCurrentAuthority::class), $conversations, $windows, app(ChatDirectRecipientAuthority::class), $store, app(RuntimeSettings::class));

    return [$ring, $store, $writer];
}

function expectChatWriteDenied(Closure $operation, ChatMessageWriteDenial $reason): void
{
    try {
        $operation();
        test()->fail('Expected typed message denial.');
    } catch (ChatMessageWriteDenied $denied) {
        expect($denied->reason)->toBe($reason)->and($denied->getMessage())->toBe('Chat message unavailable.');
    }
}

it('denies the actual internal writer when module OFF and never creates data', function (): void {
    [$actor, $peer] = chatWriterIdentities();
    $conversation = chatWriterConversation($actor, $peer);
    [, , $writer] = chatWriterFixture();
    try {
        $writer->send(Request::create('/synthetic-chat-write', 'POST'), $actor->scope, $conversation, 1, (string) Str::uuid7(now()), 'Synthetic body');
        test()->fail('Expected module denial.');
    } catch (ChatAdmissionDenied $denied) {
        expect($denied->reason)->toBe(ChatAdmissionDenial::Unavailable);
    }
    expect(DB::table('chat_conversation_messages')->count())->toBe(0)->and(DB::table('chat_conversations')->where('id', $conversation)->value('last_sequence'))->toEqual(0);
});

it('atomically writes only encrypted bounded content and returns an idempotent metadata receipt', function (): void {
    [$actor, $peer] = chatWriterIdentities();
    $conversation = chatWriterConversation($actor, $peer);
    [$ring, $store] = chatWriterFixture();
    $limits = new ChatMessageLimits(256, 5, 3, 7);
    $operation = (string) Str::uuid7(now());
    $body = 'Synthetic private text 🟢';
    $send = fn (string $text) => chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, $operation, $text, $limits));
    $first = $send($body);
    $retry = $send($body);
    expect($first->replayed)->toBeFalse()->and($retry->replayed)->toBeTrue()->and($retry->messageId)->toBe($first->messageId)
        ->and($first->sequence)->toBe(1)->and(array_keys(get_object_vars($first)))->toBe(['messageId', 'sequence', 'replayed']);
    expectChatWriteDenied(fn () => $send('Different synthetic body'), ChatMessageWriteDenial::OperationConflict);
    $message = DB::table('chat_conversation_messages')->where('id', $first->messageId)->first();
    expect($message->encrypted_body)->not->toContain($body)->and($message->body_key_version)->toBe('chat-test-v1')
        ->and(DB::table('chat_conversation_messages')->count())->toBe(1)->and(DB::table('chat_conversations')->where('id', $conversation)->value('last_sequence'))->toEqual(1);
    $context = ChatCipherContext::message($actor->scope->mode, $actor->scope->teamId, $conversation, $first->messageId, $message->author_participant_id, 1, 1, 1);
    expect($ring->decrypt($context, new ChatEncryptedValue($message->encrypted_body, $message->body_key_version)))->toBe($body);
});

it('bounds per-conversation and per-account rates without charging an already committed retry', function (): void {
    [$actor, $peer, $other] = chatWriterIdentities();
    $first = chatWriterConversation($actor, $peer);
    $second = chatWriterConversation($actor, $other);
    [, $store] = chatWriterFixture();
    $limits = new ChatMessageLimits(256, 5, 3, 7);
    $original = (string) Str::uuid7(now());
    $send = fn (string $conversation, string $id) => chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, $id, 'Synthetic rate fixture', $limits));
    $send($first, $original);
    $send($first, (string) Str::uuid7(now()));
    $send($first, (string) Str::uuid7(now()));
    expectChatWriteDenied(fn () => $send($first, (string) Str::uuid7(now())), ChatMessageWriteDenial::RateLimited);
    $send($second, (string) Str::uuid7(now()));
    $send($second, (string) Str::uuid7(now()));
    expectChatWriteDenied(fn () => $send($second, (string) Str::uuid7(now())), ChatMessageWriteDenial::RateLimited);
    expect($send($first, $original)->replayed)->toBeTrue();
    expect(DB::table('chat_conversation_messages')->count())->toBe(5);
});

it('rejects expired operation IDs, invalid text, stale participant epochs and regressed retry rights', function (): void {
    [$actor, $peer] = chatWriterIdentities();
    $conversation = chatWriterConversation($actor, $peer);
    [, $store] = chatWriterFixture();
    $limits = new ChatMessageLimits(256, 5, 3, 7);
    foreach ([(string) Str::uuid(), (string) Str::uuid7(now()->subMinutes(11)), (string) Str::uuid7(now()->addMinute())] as $invalid) {
        expectChatWriteDenied(fn () => chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, $invalid, 'Synthetic body', $limits)), ChatMessageWriteDenial::InvalidInput);
    }
    expectChatWriteDenied(fn () => chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, (string) Str::uuid7(now()), '<img src=x>', $limits)), ChatMessageWriteDenial::InvalidInput);
    $op = (string) Str::uuid7(now());
    $created = chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, $op, 'Synthetic body', $limits));
    DB::table('chat_conversation_messages')->where('id', $created->messageId)->update(['version' => 2]);
    expect(chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, $op, 'Synthetic body', $limits))->replayed)->toBeTrue();
    DB::table('settings_revisions')->where('domain', 'chat')->increment('version');
    try {
        chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, (string) Str::uuid7(now()), 'Synthetic body', $limits));
        test()->fail('Expected stale generation denial.');
    } catch (ChatAdmissionDenied $denied) {
        expect($denied->reason)->toBe(ChatAdmissionDenial::ContinuityUnproven);
    }
    expect(DB::table('chat_conversation_messages')->count())->toBe(1);
});

it('rolls back sequence and ciphertext together on transaction failure', function (): void {
    [$actor, $peer] = chatWriterIdentities();
    $conversation = chatWriterConversation($actor, $peer);
    [, $store] = chatWriterFixture();
    $limits = new ChatMessageLimits(256, 5, 3, 7);
    $operation = (string) Str::uuid7(now());
    expect(fn () => chatWriterLocked(function () use ($store, $actor, $conversation, $operation, $limits): void {
        $store->createLocked($actor, $conversation, 1, 1, $operation, 'Synthetic rollback fixture', $limits);
        throw new RuntimeException('Synthetic rollback');
    }))->toThrow(RuntimeException::class, 'Synthetic rollback');
    expect(DB::table('chat_conversation_messages')->count())->toBe(0)->and(DB::table('chat_conversations')->where('id', $conversation)->value('last_sequence'))->toEqual(0);
    expect(chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, $operation, 'Synthetic rollback fixture', $limits))->sequence)->toBe(1);
});

it('rejects stale recipient generation even when the sender is current, and denies sequence exhaustion', function (): void {
    [$actor, $peer] = chatWriterIdentities();
    $conversation = chatWriterConversation($actor, $peer);
    [, $store] = chatWriterFixture();
    $limits = new ChatMessageLimits(256, 5, 3, 7);
    $peerAccount = $peer->scope->mode === TeamsMode::TeamWorkspace
        ? DB::table('team_memberships')->where('id', $peer->id)->where('team_id', $peer->scope->teamId)->value('user_id')
        : $peer->id;
    chatWriterLocked(fn () => DB::table('users')->where('id', $peerAccount)->increment('access_revision'));
    try {
        chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, 1, (string) Str::uuid7(now()), 'Synthetic stale recipient', $limits));
        test()->fail('Expected recipient denial.');
    } catch (ChatAdmissionDenied $denied) {
        expect($denied->reason)->toBe(ChatAdmissionDenial::ContinuityUnproven);
    }
    $windows = app(ChatParticipantWindows::class);
    $newPeer = chatWriterLocked(fn () => $windows->readmitDirectLocked($peer, $conversation, 1));
    DB::table('chat_conversations')->where('id', $conversation)->update(['last_sequence' => ChatParticipantWindow::MAX_SEQUENCE]);
    expectChatWriteDenied(fn () => chatWriterLocked(fn () => $store->createLocked($actor, $conversation, 1, $newPeer->window->epoch, (string) Str::uuid7(now()), 'Synthetic sequence exhaustion', $limits)), ChatMessageWriteDenial::SequenceUnavailable);
    expect(DB::table('chat_conversation_messages')->count())->toBe(0);
});

it('shares the sender account rate across different team membership identities', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Single Workspace has no team membership identities.');
    }
    [$actor, $peer] = chatWriterIdentities();
    $userId = DB::table('team_memberships')->where('id', $actor->id)->value('user_id');
    $otherTeam = Team::create(['name' => 'Synthetic second writer team', 'description' => 'Fixture']);
    $scope = ChatScope::forMode(TeamsMode::TeamWorkspace, $otherTeam->id);
    $actor2 = new ChatParticipantIdentity($scope, (string) TeamMembership::create(['team_id' => $otherTeam->id, 'user_id' => $userId, 'active' => true, 'team_admin' => false])->id);
    $peer2 = new ChatParticipantIdentity($scope, (string) TeamMembership::create(['team_id' => $otherTeam->id, 'user_id' => User::factory()->create()->id, 'active' => true, 'team_admin' => false])->id);
    $first = chatWriterConversation($actor, $peer);
    $second = chatWriterConversation($actor2, $peer2);
    [, $store] = chatWriterFixture();
    $limits = new ChatMessageLimits(256, 5, 3, 7);
    for ($i = 0; $i < 3; $i++) {
        chatWriterLocked(fn () => $store->createLocked($actor, $first, 1, 1, (string) Str::uuid7(now()), 'Synthetic first team', $limits));
    }
    for ($i = 0; $i < 2; $i++) {
        chatWriterLocked(fn () => $store->createLocked($actor2, $second, 1, 1, (string) Str::uuid7(now()), 'Synthetic second team', $limits));
    }
    expectChatWriteDenied(fn () => chatWriterLocked(fn () => $store->createLocked($actor2, $second, 1, 1, (string) Str::uuid7(now()), 'Synthetic second team', $limits)), ChatMessageWriteDenial::RateLimited);
    expect(DB::table('chat_conversation_messages')->count())->toBe(5);
});
