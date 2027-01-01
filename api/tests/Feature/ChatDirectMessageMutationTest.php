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
use App\Queries\Chat\ChatDirectHistoryStore;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\ChatRetentionPruner;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Direct\ChatDirectConversationCreateStore;
use App\Services\Chat\Direct\ChatDirectMessageCreateStore;
use App\Services\Chat\Direct\ChatDirectMessageMutationStore;
use App\Services\Installation\InstallationProfile;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Messaging\ChatMessageLimits;
use App\Support\Chat\Messaging\ChatMessageMutationPolicy;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

function chatMutationLocked(Closure $work): mixed
{
    return DB::transaction(function () use ($work): mixed {
        AccessMutationLock::acquire();

        return $work();
    });
}

/** Synthetic store-only fixture; no runtime Chat activation or grants. */
function chatMutationFixture(): array
{
    $mode = app(InstallationProfile::class)->verifyMarker();
    $team = $mode === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic mutation team', 'description' => 'Fixture']) : null;
    $scope = ChatScope::forMode($mode, $team?->id);
    $actors = [];
    for ($i = 0; $i < 2; $i++) {
        $user = User::factory()->create();
        $id = $team === null ? (string) $user->id : (string) TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false])->id;
        $actors[] = new ChatParticipantIdentity($scope, $id);
    }
    [$actor, $peer] = $actors;
    $creator = app(ChatDirectConversationCreateStore::class);
    $pair = chatMutationLocked(fn () => $creator->createLocked($actor, $peer));
    $ring = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'chat-mutation-test', ['chat-mutation-test' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
    $windows = app(ChatParticipantWindows::class);
    $conversations = app(ChatDirectConversationQuery::class);
    $writer = new ChatDirectMessageCreateStore($windows, $conversations, $ring);
    $mutator = new ChatDirectMessageMutationStore($windows, $conversations, $ring);
    $reader = new ChatDirectHistoryStore($windows, $conversations, $ring);
    $createOp = (string) Str::uuid7(now());
    $limits = new ChatMessageLimits(256, 60, 30, 7);
    $created = chatMutationLocked(fn () => $writer->createLocked($actor, $pair->conversationId, 1, 1, $createOp, 'Synthetic original', $limits));

    return [$actor, $peer, $pair, $created, $createOp, $writer, $mutator, $reader, $limits];
}

function expectChatMutationDenied(Closure $work, ChatMessageWriteDenial $reason): void
{
    try {
        $work();
        test()->fail('Expected message denial.');
    } catch (ChatMessageWriteDenied $denied) {
        expect($denied->reason)->toBe($reason);
    }
}

it('atomically edits then tombstones own content while immutable encrypted receipts preserve exact operation retry and original expiry', function (): void {
    [$actor, , $pair, $created, $createOp, $writer, $mutator, $reader, $limits] = chatMutationFixture();
    $policy = new ChatMessageMutationPolicy(256, 15, true);
    $before = DB::table('chat_conversation_messages')->where('id', $created->messageId)->first();
    $editOp = (string) Str::uuid7(now());
    $edit = fn (string $body, string $op = '') => chatMutationLocked(fn () => $mutator->editLocked($actor, $pair->conversationId, $created->messageId, 1, 1, 1, $op === '' ? $editOp : $op, $body, $policy));
    $edited = $edit('Synthetic revised');
    expect($edited->resultVersion)->toBe(2)->and($edited->resultState)->toBe('active')->and($edited->replayed)->toBeFalse();
    expect($edit('Synthetic revised')->replayed)->toBeTrue();
    expectChatMutationDenied(fn () => $edit('Different'), ChatMessageWriteDenial::OperationConflict);
    expectChatMutationDenied(fn () => $edit('Synthetic revised', (string) Str::uuid7(now())), ChatMessageWriteDenial::OperationConflict);
    expectChatMutationDenied(fn () => $edit('Synthetic revised', $createOp), ChatMessageWriteDenial::OperationConflict);
    $after = DB::table('chat_conversation_messages')->where('id', $created->messageId)->first();
    expect($after->encrypted_body)->not->toBe($before->encrypted_body)->and($after->created_at)->toBe($before->created_at)->and($after->expires_at)->toBe($before->expires_at);
    expect(chatMutationLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 25))->messages()[0]['body'])->toBe('Synthetic revised');
    $deleteOp = (string) Str::uuid7(now());
    $delete = fn (string $op) => chatMutationLocked(fn () => $mutator->deleteLocked($actor, $pair->conversationId, $created->messageId, 1, 2, $op, $policy));
    expectChatMutationDenied(fn () => $delete($editOp), ChatMessageWriteDenial::OperationConflict);
    $deleted = $delete($deleteOp);
    expect($deleted->resultVersion)->toBe(3)->and($deleted->resultState)->toBe('deleted')->and($delete($deleteOp)->replayed)->toBeTrue();
    $tombstone = DB::table('chat_conversation_messages')->where('id', $created->messageId)->first();
    expect($tombstone->encrypted_body)->toBeNull()->and($tombstone->body_key_version)->toBeNull()->and($tombstone->expires_at)->toBe($before->expires_at);
    expect($edit('Synthetic revised')->resultVersion)->toBe(2); // earlier committed result, not a resurrection.
    expect(chatMutationLocked(fn () => $writer->createLocked($actor, $pair->conversationId, 1, 1, $createOp, 'Synthetic original', $limits))->replayed)->toBeTrue();
    expectChatMutationDenied(fn () => chatMutationLocked(fn () => $writer->createLocked($actor, $pair->conversationId, 1, 1, $editOp, 'Synthetic original', $limits)), ChatMessageWriteDenial::OperationConflict);
    $projection = chatMutationLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 25))->messages()[0];
    expect($projection['state'])->toBe('deleted')->and(array_key_exists('body', $projection))->toBeFalse();
    $ops = DB::table('chat_conversation_message_operations')->where('message_id', $created->messageId)->get();
    expect($ops->count())->toBe(3);
    foreach ($ops as $op) {
        expect($op->encrypted_fingerprint)->not->toContain('Synthetic original', 'Synthetic revised', hash('sha256', 'edit'."\0".'Synthetic revised'));
    }
    expect(DB::table('chat_conversation_messages')->count())->toBe(1)->and(DB::table('chat_conversations')->where('id', $pair->conversationId)->value('last_sequence'))->toEqual(1);
});

it('denies disabled flags, expired edit window and another author while deletion can remain allowed before retention expiry', function (): void {
    [$actor, $peer, $pair, $created, , , $mutator] = chatMutationFixture();
    expectChatMutationDenied(fn () => chatMutationLocked(fn () => $mutator->editLocked($actor, $pair->conversationId, $created->messageId, 1, 1, 1, (string) Str::uuid7(now()), 'Synthetic edit', new ChatMessageMutationPolicy(256, 0, true))), ChatMessageWriteDenial::ActionUnavailable);
    expectChatMutationDenied(fn () => chatMutationLocked(fn () => $mutator->deleteLocked($actor, $pair->conversationId, $created->messageId, 1, 1, (string) Str::uuid7(now()), new ChatMessageMutationPolicy(256, 15, false))), ChatMessageWriteDenial::ActionUnavailable);
    try {
        chatMutationLocked(fn () => $mutator->deleteLocked($peer, $pair->conversationId, $created->messageId, 1, 1, (string) Str::uuid7(now()), new ChatMessageMutationPolicy(256, 15, true)));
        test()->fail('Expected author denial.');
    } catch (ChatAdmissionDenied $denied) {
        expect($denied->reason)->toBe(ChatAdmissionDenial::ScopeDenied);
    }
    $this->travel(16)->minutes();
    expectChatMutationDenied(fn () => chatMutationLocked(fn () => $mutator->editLocked($actor, $pair->conversationId, $created->messageId, 1, 1, 1, (string) Str::uuid7(now()), 'Synthetic too late', new ChatMessageMutationPolicy(256, 15, true))), ChatMessageWriteDenial::ActionUnavailable);
    $receipt = chatMutationLocked(fn () => $mutator->deleteLocked($actor, $pair->conversationId, $created->messageId, 1, 1, (string) Str::uuid7(now()), new ChatMessageMutationPolicy(256, 15, true)));
    expect($receipt->resultState)->toBe('deleted');
    $this->travelBack();
});

it('denies stale peer edit and permits current own author deletion without regranting peer', function (): void {
    [$actor, $peer, $pair, $created, , , $mutator] = chatMutationFixture();
    $peerUser = $peer->scope->mode === TeamsMode::TeamWorkspace
        ? DB::table('team_memberships')->where('id', $peer->id)->value('user_id') : $peer->id;
    DB::table('users')->where('id', $peerUser)->increment('access_revision');
    try {
        chatMutationLocked(fn () => $mutator->editLocked($actor, $pair->conversationId, $created->messageId, 1, 1, 1, (string) Str::uuid7(now()), 'Synthetic no peer', new ChatMessageMutationPolicy(256, 15, true)));
        test()->fail('Expected stale peer denial.');
    } catch (ChatAdmissionDenied $denied) {
        expect($denied->reason)->toBe(ChatAdmissionDenial::ContinuityUnproven);
    }
    expect(chatMutationLocked(fn () => $mutator->deleteLocked($actor, $pair->conversationId, $created->messageId, 1, 1, (string) Str::uuid7(now()), new ChatMessageMutationPolicy(256, 15, true)))->resultState)->toBe('deleted');
    expect(DB::table('chat_conversation_participants')->where('conversation_id', $pair->conversationId)->where('epoch', 1)->count())->toBe(2);
});

it('purges expired protected receipts and expired message content without rewinding sequence, including while module OFF', function (): void {
    [, , $pair, $created] = chatMutationFixture();
    $pruner = app(ChatRetentionPruner::class);
    $pruner->pruneExpired();
    expect(DB::table('chat_conversation_message_operations')->count())->toBe(1)->and(DB::table('chat_conversation_messages')->count())->toBe(1);
    $this->travel(11)->minutes();
    $pruner->pruneExpired();
    expect(DB::table('chat_conversation_message_operations')->count())->toBe(0)->and(DB::table('chat_conversation_messages')->count())->toBe(1);
    $this->travel(8)->days();
    $pruner->pruneExpired();
    expect(DB::table('chat_conversation_messages')->count())->toBe(0)->and(DB::table('chat_conversations')->where('id', $pair->conversationId)->value('last_sequence'))->toEqual(1)
        ->and(DB::table('chat_conversation_participants')->where('conversation_id', $pair->conversationId)->count())->toBe(2)
        ->and(DB::table('chat_conversation_message_operations')->where('message_id', $created->messageId)->count())->toBe(0);
    $this->travelBack();
});

it('rolls back edited ciphertext/version and operation receipt together if transaction aborts', function (): void {
    [$actor, , $pair, $created, , , $mutator, $reader] = chatMutationFixture();
    $policy = new ChatMessageMutationPolicy(256, 15, true);
    $operation = (string) Str::uuid7(now());
    $before = DB::table('chat_conversation_messages')->where('id', $created->messageId)->first();
    expect(fn () => chatMutationLocked(function () use ($actor, $pair, $created, $mutator, $policy, $operation): void {
        $mutator->editLocked($actor, $pair->conversationId, $created->messageId, 1, 1, 1, $operation, 'Synthetic rollback changed', $policy);
        throw new RuntimeException('Synthetic mutation rollback');
    }))->toThrow(RuntimeException::class, 'Synthetic mutation rollback');
    $after = DB::table('chat_conversation_messages')->where('id', $created->messageId)->first();
    expect((int) $after->version)->toBe(1)->and($after->encrypted_body)->toBe($before->encrypted_body)
        ->and(DB::table('chat_conversation_message_operations')->where('message_id', $created->messageId)->count())->toBe(1);
    expect(chatMutationLocked(fn () => $reader->readLocked($actor, $pair->conversationId, 1, null, 25))->messages()[0]['body'])->toBe('Synthetic original');
    expect(chatMutationLocked(fn () => $mutator->editLocked($actor, $pair->conversationId, $created->messageId, 1, 1, 1, $operation, 'Synthetic rollback changed', $policy))->resultVersion)->toBe(2);
});
