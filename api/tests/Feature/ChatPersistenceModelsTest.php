<?php

use App\Enums\Installation\TeamsMode;
use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\ChatParticipant;
use App\Models\ChatSpace;
use App\Models\ChatSpaceMessage;
use App\Models\ChatSpaceParticipant;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Services\Installation\InstallationProfile;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('uses scoped identity and immutable message expiry without serializing chat secrets or related records', function (): void {
    $mode = app(InstallationProfile::class)->verify();
    $teams = $mode === TeamsMode::TeamWorkspace;
    [$first, $second] = User::factory()->count(2)->create();
    $teamId = null;
    $memberId = $first->id;
    $peerId = $second->id;
    if ($teams) {
        $team = Team::create(['name' => 'Synthetic chat model fixture', 'description' => 'Synthetic']);
        $teamId = $team->id;
        $memberId = TeamMembership::create(['team_id' => $teamId, 'user_id' => $first->id, 'active' => true, 'team_admin' => false])->id;
        $peerId = TeamMembership::create(['team_id' => $teamId, 'user_id' => $second->id, 'active' => true, 'team_admin' => false])->id;
    }
    $pair = [$memberId, $peerId];
    sort($pair, SORT_STRING);
    $scope = ChatScope::forMode($mode, $teamId);
    $identity = new ChatParticipantIdentity($scope, $memberId);
    $creator = $teams ? ['team_id' => $teamId, 'created_by_membership_id' => $memberId] : ['created_by_user_id' => $memberId];
    $identityFields = $teams ? ['team_id' => $teamId, 'membership_id' => $memberId] : ['user_id' => $memberId];
    $pairFields = $teams ? ['direct_first_membership_id' => $pair[0], 'direct_second_membership_id' => $pair[1]] : ['direct_first_user_id' => $pair[0], 'direct_second_user_id' => $pair[1]];
    $conversationId = (string) Str::uuid7();
    $participantId = (string) Str::uuid7();
    $baseWindow = ['epoch' => 1, 'joined_after_sequence' => 0, 'last_read_sequence' => 0,
        'admitted_access_revision' => 1, 'admitted_auth_policy_version' => 1, 'admitted_chat_policy_version' => 1,
        'admitted_security_version' => 0, 'joined_at' => now(), 'muted' => false];
    DB::table('chat_conversations')->insert(['id' => $conversationId, 'kind' => 'direct', ...$creator, ...$pairFields, 'last_sequence' => 1, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('chat_conversation_participants')->insert(['id' => $participantId, 'conversation_id' => $conversationId, ...$identityFields, ...$baseWindow]);
    $messageId = (string) Str::uuid7();
    $message = ['author_epoch' => 1, 'client_operation_id' => (string) Str::uuid7(), 'sequence' => 1, 'version' => 1, 'state' => 'active',
        'encrypted_body' => 'synthetic-ciphertext', 'body_key_version' => 'fixture', 'created_at' => now(), 'expires_at' => now()->addMinute()];
    DB::table('chat_conversation_messages')->insert(['id' => $messageId, 'conversation_id' => $conversationId, 'author_participant_id' => $participantId, ...$message]);
    $query = ChatConversation::query()->whereKey($conversationId)->direct()->active();
    if ($teams) {
        expect((clone $query)->inTeam((string) Str::uuid7())->exists())->toBeFalse();
        $query->inTeam($teamId);
    }
    $room = $query->sole();
    $participant = ChatParticipant::query()->inConversation($conversationId)->forIdentity($identity)->sole();
    $msg = $room->messages()->sole();
    expect($participant->conversation->id)->toBe($conversationId)
        ->and($participant->epoch)->toBe(1)
        ->and($participant->muted)->toBeFalse()
        ->and($msg->author->id)->toBe($participantId)
        ->and($msg->sequence)->toBe(1)
        ->and($msg->expires_at)->toBeInstanceOf(CarbonImmutable::class)
        ->and(ChatMessage::query()->expiredAt(now())->exists())->toBeFalse();
    expect($room->load('participants', 'messages')->toArray())->not->toHaveKeys(['participants', 'messages', 'direct_first_membership_id', 'direct_first_user_id'])
        ->and($msg->load('author')->toArray())->not->toHaveKeys(['encrypted_body', 'body_key_version', 'client_operation_id', 'author'])
        ->and($participant->toArray())->not->toHaveKeys(['admitted_access_revision', 'membership_id', 'user_id']);

    $spaceId = (string) Str::uuid7();
    $spaceParticipantId = (string) Str::uuid7();
    $spaceMessageId = (string) Str::uuid7();
    DB::table('chat_spaces')->insert(['id' => $spaceId, 'kind' => 'private_group', ...$creator,
        'encrypted_name' => 'synthetic-name-ciphertext', 'name_key_version' => 'fixture', 'last_sequence' => 1, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('chat_space_participants')->insert(['id' => $spaceParticipantId, 'space_id' => $spaceId, ...$identityFields, ...$baseWindow, 'role' => 'manager']);
    DB::table('chat_space_messages')->insert(['id' => $spaceMessageId, 'space_id' => $spaceId, 'author_participant_id' => $spaceParticipantId, ...$message]);
    $spaceQuery = ChatSpace::query()->whereKey($spaceId)->active();
    if ($teams) {
        expect((clone $spaceQuery)->inTeam((string) Str::uuid7())->exists())->toBeFalse();
        $spaceQuery->inTeam($teamId);
        expect(ChatSpaceParticipant::query()->forTeamMember($teamId, $spaceId, $memberId)->sole()->id)->toBe($spaceParticipantId);
    }
    $space = $spaceQuery->sole();
    $spaceMember = $space->participants()->sole();
    $spaceMessage = $space->messages()->sole();
    expect($spaceMember->space->id)->toBe($spaceId)->and($spaceMessage->author->id)->toBe($spaceParticipantId)
        ->and($spaceMessage->expires_at)->toBeInstanceOf(CarbonImmutable::class)
        ->and($space->load('messages')->toArray())->not->toHaveKeys(['encrypted_name', 'name_key_version', 'messages'])
        ->and($spaceMessage->toArray())->not->toHaveKeys(['encrypted_body', 'body_key_version', 'client_operation_id']);
    $this->travel(2)->minutes();
    expect(ChatMessage::query()->expiredAt(now())->sole()->id)->toBe($messageId)
        ->and(ChatSpaceMessage::query()->expiredAt(now())->sole()->id)->toBe($spaceMessageId);
});
