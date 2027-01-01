<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Jobs\SendAccountNoticePush;
use App\Jobs\SendChatSpaceInvalidation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Chat\ChatNoticeAccess;
use App\Services\Chat\ChatRetentionPruner;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Chat\Spaces\DefaultTeamChannel;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Notifications\Push\ChatNoticeDelivery;
use App\Services\Notifications\Push\NativeNoticeContent;
use App\Services\Notifications\Push\PushDelivery;
use App\Services\Notifications\PushSubscriptions;
use App\Services\Realtime\Invalidation;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;

uses(RefreshDatabase::class);

function spacesRuntimeActor(Team $team, array $permissions, bool $admin = false): User
{
    $user = User::factory()->create();
    $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => $admin]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Synthetic space role '.$user->id, 'active' => true]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $member->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    foreach ($permissions as $permission) {
        DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => $permission]);
    }

    return $user;
}

function spacesRuntimeSession(User $user): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)];
}

it('keeps Teams OFF direct-only, without any default channel registry or space route', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace) {
        expect(Route::has('api.v1.workspace.chat.spaces.index'))->toBeTrue();

        return;
    }
    expect(Schema::hasTable('chat_default_channels'))->toBeFalse()->and(Route::has('api.v1.workspace.chat.spaces.index'))->toBeFalse();
    expect(app(AddonPermissions::class)->team(AddonKey::Chat))->toBe([]);
});

it('creates one built-in logical channel without a member, fences discovery, materializes only an exact authorized actor and preserves rejoin history boundaries', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams OFF is direct-only.');
    }
    setForceMfaFixture(false);
    config(['realtime.enabled' => false]);
    $keys = new class implements ChatKeySource
    {
        private ChatKeyRing $key;

        public function __construct()
        {
            $this->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture', ['fixture' => base64_encode(random_bytes(32))]);
        }

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    $this->app->instance(ChatKeySource::class, $keys);
    DB::transaction(fn () => app(AddonPermissions::class)->register(AddonKey::Chat));
    setRuntimeFixture('chat', ['enabled' => true, 'team_channels_enabled' => true]);
    $team = Team::create(['name' => 'Synthetic default team'])->refresh();
    $other = Team::create(['name' => 'Synthetic other team'])->refresh();
    DefaultTeamChannel::ensure($team);
    $id = DB::table('chat_default_channels')->where('team_id', $team->id)->value('channel_id');
    expect(DB::table('chat_default_channels')->count())->toBe(2)->and(DB::table('chat_spaces')->count())->toBe(0)->and(DB::table('team_memberships')->count())->toBe(0);
    $base = '/api/v1/workspace/'.$team->id.'/chat/spaces';
    $ungranted = spacesRuntimeActor($team, ['team.chat.view'], true);
    $this->actingAs($ungranted, 'web')->withSession(spacesRuntimeSession($ungranted))->getJson($base)->assertNotFound();
    $outside = spacesRuntimeActor($other, ['team.chat.view', 'team.chat.channels.view']);
    $this->actingAs($outside, 'web')->withSession(spacesRuntimeSession($outside))->getJson($base)->assertNotFound();
    $this->postJson($base.'/'.$id.'/read', ['kind' => 'channel', 'epoch' => 1, 'message_id' => (string) Str::uuid7(), 'sequence' => 1])->assertNotFound();
    $member = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.channels.view']);
    $this->actingAs($member, 'web')->withSession(spacesRuntimeSession($member));
    $this->getJson($base)->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.built_in', true)->assertJsonPath('data.0.can_join', true)->assertJsonPath('data.0.can_manage', false)->assertJsonPath('data.0.participant', null);
    $this->getJson($base.'/directory')->assertOk()->assertJsonCount(0, 'data');
    $this->postJson($base.'/'.$id.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertOk()->assertJsonPath('epoch', 1)->assertJsonPath('roster_version', 2);
    expect(DB::table('chat_space_participants')->where('space_id', $id)->value('role'))->toBe('member')->and(DB::table('chat_default_channels')->where('team_id', $team->id)->value('materialized_space_id'))->toBe($id);
    expect(DB::table('chat_spaces')->where('id', $id)->value('encrypted_name'))->not->toContain('General');
    DB::table('chat_spaces')->where('id', $id)->update(['last_sequence' => 7]);
    $member->increment('access_revision');
    $this->actingAs($member->fresh(), 'web')->withSession(spacesRuntimeSession($member->fresh()));
    $this->getJson($base)->assertOk()->assertJsonPath('data.0.membership_state', 'readmit_required')->assertJsonMissingPath('data.0.recent');
    $this->postJson($base.'/'.$id.'/read', ['kind' => 'channel', 'epoch' => 1, 'message_id' => (string) Str::uuid7(), 'sequence' => 1])->assertConflict();
    $this->postJson($base.'/'.$id.'/join', ['roster_version' => 2, 'previous_epoch' => 1])->assertOk()->assertJsonPath('epoch', 2);
    expect((int) DB::table('chat_space_participants')->where('space_id', $id)->value('joined_after_sequence'))->toBe(7);
    $manager = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.send', 'team.chat.channels.view', 'team.chat.channels.send', 'team.chat.channels.create', 'team.chat.channels.manage']);
    $this->actingAs($manager, 'web')->withSession(spacesRuntimeSession($manager));
    $this->postJson($base, ['kind' => 'channel', 'name' => 'GENERAL', 'visibility' => 'team', 'policy_version' => 1])->assertNotFound();
    $public = $this->postJson($base, ['kind' => 'channel', 'name' => 'Operations', 'visibility' => 'team', 'policy_version' => 1])->assertCreated()->json('id');
    $private = $this->postJson($base, ['kind' => 'channel', 'name' => 'Private notes', 'visibility' => 'private', 'policy_version' => 1])->assertCreated()->json('id');
    $this->actingAs($member->fresh(), 'web')->withSession(spacesRuntimeSession($member->fresh()));
    $this->getJson($base.'/directory')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $public)->assertJsonMissingPath('data.0.recent');
    $this->postJson($base.'/'.$private.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertNotFound();
    $this->postJson($base.'/'.$public.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertOk();
    expect(DB::table('chat_space_participants')->where('space_id', $public)->count())->toBe(2);
    $team->update(['active' => false]);
    $this->getJson($base)->assertForbidden();
    $team->update(['active' => true]);
    expect(DB::table('chat_default_channels')->where('team_id', $team->id)->value('channel_id'))->toBe($id);
});

it('sends encrypted default-channel messages with exact epoch history, idempotency, own edits, retention and shared account rate budget', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams OFF is direct-only.');
    }
    setForceMfaFixture(false);
    config(['realtime.enabled' => false, 'webpush.enabled' => false]);
    $source = new class implements ChatKeySource
    {
        private ChatKeyRing $key;

        public function __construct()
        {
            $this->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'transport', ['transport' => base64_encode(random_bytes(32))]);
        }

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    DB::transaction(fn () => app(AddonPermissions::class)->register(AddonKey::Chat));
    setRuntimeFixture('chat', ['enabled' => true, 'team_channels_enabled' => true, 'author_delete_enabled' => true, 'edit_window_minutes' => 15, 'account_messages_per_minute' => 5, 'conversation_messages_per_minute' => 3]);
    $team = Team::create(['name' => 'Synthetic message team'])->refresh();
    $id = DB::table('chat_default_channels')->where('team_id', $team->id)->value('channel_id');
    $permissions = ['team.chat.view', 'team.chat.send', 'team.chat.dm.create', 'team.chat.channels.view', 'team.chat.channels.send'];
    $sender = spacesRuntimeActor($team, $permissions);
    $peer = spacesRuntimeActor($team, $permissions);
    $viewer = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.channels.view']);
    $base = '/api/v1/workspace/'.$team->id.'/chat';
    $space = $base.'/spaces/'.$id;
    $messages = $space.'/messages';
    $read = $messages.'?kind=channel&epoch=1';
    $send = fn (string $body, ?string $op = null) => ['kind' => 'channel', 'epoch' => 1, 'operation_id' => $op ?? (string) Str::uuid7(), 'body' => $body];
    $this->actingAs($sender, 'web')->withSession(spacesRuntimeSession($sender));
    $this->postJson($space.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertOk();
    $this->actingAs($peer, 'web')->withSession(spacesRuntimeSession($peer));
    $this->postJson($space.'/join', ['roster_version' => 2, 'previous_epoch' => null])->assertOk();
    $this->actingAs($sender, 'web')->withSession(spacesRuntimeSession($sender));
    $input = $send('Synthetic first message');
    $first = $this->postJson($messages, $input)->assertCreated()->assertJsonPath('sequence', 1)->json('message_id');
    $this->postJson($messages, $input)->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('message_id', $first);
    $this->postJson($messages, [...$input, 'body' => 'Different'])->assertConflict();
    expect(DB::table('chat_space_messages')->where('id', $first)->value('encrypted_body'))->not->toContain('Synthetic first message');
    expect(DB::table('chat_space_notice_sources')->count())->toBe(0); // default dm_mentions does not produce space notices.

    $this->actingAs($viewer, 'web')->withSession(spacesRuntimeSession($viewer));
    $this->postJson($space.'/join', ['roster_version' => 3, 'previous_epoch' => null])->assertOk();
    $this->getJson($read)->assertOk()->assertJsonCount(0, 'messages');
    $this->postJson($messages, $send('View-only cannot send'))->assertNotFound();
    $this->actingAs($sender, 'web')->withSession(spacesRuntimeSession($sender));
    setRuntimeFixture('chat', ['notification_category' => 'all_messages']);
    Queue::fake();
    $secondInput = $send('Synthetic second message');
    $second = $this->postJson($messages, $secondInput)->assertCreated()->json('message_id');
    $this->postJson($messages, $secondInput)->assertOk();
    $notices = DB::table('chat_space_notice_sources')->where('message_id', $second)->get();
    expect($notices->count())->toBe(2)->and($notices->pluck('user_id')->map(fn ($id) => (string) $id)->all())->toContain($peer->id, $viewer->id);
    Queue::assertNotPushed(SendAccountNoticePush::class);
    $peerNotice = $notices->firstWhere('user_id', $peer->id)->notice_id;
    $this->actingAs($peer, 'web')->withSession(spacesRuntimeSession($peer));
    $this->getJson($base.'/spaces')->assertOk()->assertJsonPath('data.0.recent.unread_count', 2)->assertJsonPath('data.0.recent.read_sequence', 0)->assertJsonMissingPath('data.0.recent.body');
    $this->getJson('/api/v1/account/chat-alerts?team='.$team->id)->assertOk()
        ->assertJsonPath('unread_count', 2)->assertJsonPath('rooms.0.kind', 'channel')
        ->assertJsonPath('rooms.0.incoming_sequence', 2)->assertJsonMissingPath('rooms.0.body');

    $this->getJson($read)->assertOk();
    $this->getJson($base.'/spaces')->assertOk()->assertJsonPath('data.0.recent.unread_count', 2);
    $marker = ['kind' => 'channel', 'epoch' => 1, 'message_id' => $second, 'sequence' => 2];
    $this->postJson($space.'/read', $marker)->assertOk()->assertJsonPath('read_sequence', 2);
    $this->postJson($space.'/read', [...$marker, 'message_id' => $first, 'sequence' => 1])->assertOk()->assertJsonPath('read_sequence', 2);
    $this->getJson($base.'/spaces')->assertOk()->assertJsonPath('data.0.recent.unread_count', 0);
    $this->actingAs($viewer, 'web')->withSession(spacesRuntimeSession($viewer));
    $this->getJson($base.'/spaces')->assertOk()->assertJsonPath('data.0.recent.unread_count', 1);
    $this->postJson($space.'/read', [...$marker, 'message_id' => $first, 'sequence' => 1])->assertUnprocessable();
    $this->actingAs($peer, 'web')->withSession(spacesRuntimeSession($peer));
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonCount(0, 'items')->assertJsonPath('unread_count', 0);
    expect(app(ChatNoticeAccess::class)->destination($peer, $peerNotice))
        ->toBe(['chat_space_id' => $id, 'chat_space_kind' => 'channel', 'chat_team_id' => $team->id]);
    expect(app(ChatNoticeDelivery::class)->allowed($peer, $peerNotice))->toBeFalse();
    $this->actingAs($sender, 'web')->withSession(spacesRuntimeSession($sender));

    $this->postJson($messages, $send('Synthetic third message'))->assertCreated();
    $this->postJson($messages, $send('Channel limit'))->assertTooManyRequests();
    $this->actingAs($viewer, 'web')->withSession(spacesRuntimeSession($viewer));
    $this->getJson($read.'&limit=1')->assertOk()->assertJsonCount(1, 'messages')->assertJsonPath('messages.0.own', false);
    $cursor = $this->getJson($read.'&limit=1')->assertOk()->json('next_cursor');
    $this->getJson($read.'&cursor='.rawurlencode($cursor))->assertOk()->assertJsonPath('messages.0.id', $second)->assertJsonCount(1, 'messages');
    $this->actingAs($peer, 'web')->withSession(spacesRuntimeSession($peer));
    $this->patchJson($messages.'/'.$second, [...$send('Not my message'), 'version' => 1])->assertNotFound();
    $this->actingAs($sender, 'web')->withSession(spacesRuntimeSession($sender));
    $edit = [...$send('Synthetic edited message'), 'version' => 1];
    $this->patchJson($messages.'/'.$second, $edit)->assertOk()->assertJsonPath('result_version', 2);
    $this->patchJson($messages.'/'.$second, $edit)->assertOk()->assertJsonPath('replayed', true);
    $delete = ['kind' => 'channel', 'epoch' => 1, 'version' => 2, 'operation_id' => (string) Str::uuid7()];
    $this->deleteJson($messages.'/'.$second, $delete)->assertOk()->assertJsonPath('result_state', 'deleted');
    $this->deleteJson($messages.'/'.$second, $delete)->assertOk()->assertJsonPath('replayed', true);
    expect(DB::table('chat_space_messages')->where('id', $second)->value('encrypted_body'))->toBeNull();
    expect(app(ChatNoticeAccess::class)->destination($peer, $peerNotice))->toBeNull();

    $peerMembership = DB::table('team_memberships')->where('team_id', $team->id)->where('user_id', $peer->id)->value('id');
    $direct = $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerMembership])->assertCreated();
    $directMessages = $base.'/direct-conversations/'.$direct->json('conversation_id').'/messages';
    $directInput = fn (string $body) => ['epoch' => $direct->json('epoch'), 'operation_id' => (string) Str::uuid7(), 'body' => $body];
    $this->postJson($directMessages, $directInput('Synthetic direct one'))->assertCreated();
    $this->postJson($directMessages, $directInput('Synthetic direct two'))->assertCreated();
    $this->postJson($directMessages, $directInput('Combined account limit'))->assertTooManyRequests();
    $viewer->increment('access_revision');
    $this->actingAs($viewer->fresh(), 'web')->withSession(spacesRuntimeSession($viewer->fresh()));
    $this->getJson($read)->assertConflict();
    $this->postJson($space.'/join', ['roster_version' => 4, 'previous_epoch' => 1])->assertOk()->assertJsonPath('epoch', 2);
    $this->getJson($messages.'?kind=channel&epoch=2')->assertOk()->assertJsonCount(0, 'messages');
    $this->getJson($messages.'?kind=channel&epoch=2&cursor='.rawurlencode($cursor))->assertUnprocessable();
    DB::table('chat_space_messages')->where('id', $first)->update(['expires_at' => now()->addSecond()]);
    $this->travel(2)->seconds();
    setRuntimeFixture('chat', ['enabled' => false]);
    app(ChatRetentionPruner::class)->pruneExpired();
    expect(DB::table('chat_space_messages')->where('id', $first)->exists())->toBeFalse()->and(DB::table('chat_space_message_operations')->where('message_id', $first)->exists())->toBeFalse();
});

it('exposes group invitations only to their exact eligible recipient and protects system channels from manager lifecycle', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams OFF is direct-only.');
    }
    setForceMfaFixture(false);
    $source = new class implements ChatKeySource
    {
        private ChatKeyRing $key;

        public function __construct()
        {
            $this->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'lifecycle', ['lifecycle' => base64_encode(random_bytes(32))]);
        }

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    DB::transaction(fn () => app(AddonPermissions::class)->register(AddonKey::Chat));
    setRuntimeFixture('chat', ['enabled' => true, 'team_channels_enabled' => true]);
    setRuntimeFixture('chat_spaces', ['private_groups_enabled' => true]);
    $team = Team::create(['name' => 'Synthetic lifecycle team'])->refresh();
    $manager = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.send', 'team.chat.groups.view', 'team.chat.groups.send', 'team.chat.groups.create', 'team.chat.groups.manage', 'team.chat.channels.view', 'team.chat.channels.manage', 'team.chat.channels.create', 'team.chat.channels.send']);
    $recipient = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.groups.view', 'team.chat.groups.manage', 'team.chat.channels.view']);
    $other = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.groups.view', 'team.chat.channels.view']);
    $base = '/api/v1/workspace/'.$team->id.'/chat/spaces';
    $this->actingAs($manager, 'web')->withSession(spacesRuntimeSession($manager));
    $default = $this->getJson($base)->assertOk()->assertJsonPath('data.0.built_in', true)->json('data.0.id');
    $this->postJson($base.'/'.$default.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertOk();
    $this->patchJson($base.'/'.$default, ['kind' => 'channel', 'roster_version' => 2, 'epoch' => 1, 'name' => 'Cannot rename system'])->assertNotFound();
    $this->postJson($base.'/'.$default.'/archive', ['kind' => 'channel', 'roster_version' => 2, 'epoch' => 1])->assertNotFound();
    $group = $this->postJson($base, ['kind' => 'private_group', 'visibility' => 'private', 'name' => 'Synthetic Private', 'policy_version' => 1])->assertCreated()->json('id');
    $url = $base.'/'.$group;
    $identity = DB::table('team_memberships')->where('team_id', $team->id)->where('user_id', $recipient->id)->value('id');
    $private = $this->postJson($base, ['kind' => 'channel', 'visibility' => 'private', 'name' => 'Synthetic Private Channel', 'policy_version' => 1])->assertCreated()->json('id');
    $privateUrl = $base.'/'.$private;
    $this->getJson($privateUrl.'/recipients?kind=channel&epoch=1')->assertOk();
    $this->postJson($base.'/'.$default.'/invitations', ['kind' => 'channel', 'roster_version' => 2, 'epoch' => 1, 'recipient_identity' => $identity, 'previous_invite_revision' => null])->assertNotFound();
    $privateInvite = $this->postJson($privateUrl.'/invitations', ['kind' => 'channel', 'roster_version' => 1, 'epoch' => 1, 'recipient_identity' => $identity, 'previous_invite_revision' => null])->assertCreated()->json('id');
    $this->actingAs($other, 'web')->withSession(spacesRuntimeSession($other));
    $this->getJson($base.'/invitations?kind=channel')->assertOk()->assertJsonCount(0, 'data');
    $this->postJson($privateUrl.'/invitations/'.$privateInvite.'/accept', ['kind' => 'channel', 'roster_version' => 2, 'invite_revision' => 1, 'previous_epoch' => null])->assertNotFound();
    $this->actingAs($recipient, 'web')->withSession(spacesRuntimeSession($recipient));
    $this->postJson($privateUrl.'/join', ['roster_version' => 2, 'previous_epoch' => null])->assertNotFound();
    $this->getJson($base.'/invitations?kind=channel')->assertOk()->assertJsonPath('data.0.id', $privateInvite)->assertJsonPath('data.0.kind', 'channel');
    $this->postJson($privateUrl.'/invitations/'.$privateInvite.'/accept', ['kind' => 'channel', 'roster_version' => 2, 'invite_revision' => 1, 'previous_epoch' => null])->assertOk()->assertJsonPath('epoch', 1);
    $this->getJson($privateUrl.'/members?kind=channel&epoch=1')->assertOk()->assertJsonCount(2, 'data');
    $this->actingAs($manager, 'web')->withSession(spacesRuntimeSession($manager));

    $this->getJson($url.'/members?kind=private_group&epoch=1')->assertOk()->assertJsonCount(1, 'data');
    $candidates = $this->getJson($url.'/recipients?epoch=1')->assertOk();
    expect(collect($candidates->json('data'))->pluck('identity')->all())->toContain($identity);
    $invite = $this->postJson($url.'/invitations', ['roster_version' => 1, 'epoch' => 1, 'recipient_identity' => $identity, 'previous_invite_revision' => null])->assertCreated()->json('id');
    $this->actingAs($other, 'web')->withSession(spacesRuntimeSession($other));
    $this->getJson($base.'/invitations')->assertOk()->assertJsonCount(0, 'data');
    $this->postJson($url.'/invitations/'.$invite.'/accept', ['roster_version' => 2, 'invite_revision' => 1, 'previous_epoch' => null])->assertNotFound();
    $this->actingAs($recipient, 'web')->withSession(spacesRuntimeSession($recipient));
    $this->getJson($base.'/invitations')->assertOk()->assertJsonPath('data.0.id', $invite)->assertJsonPath('data.0.name', 'Synthetic Private');
    $joined = $this->postJson($url.'/invitations/'.$invite.'/accept', ['roster_version' => 2, 'invite_revision' => 1, 'previous_epoch' => null])->assertOk()->assertJsonPath('epoch', 1)->json('participant_id');
    $this->getJson($url.'/members?kind=private_group&epoch=1')->assertOk()->assertJsonCount(2, 'data');
    $this->actingAs($manager, 'web')->withSession(spacesRuntimeSession($manager));
    $target = collect($this->getJson($url.'/members?kind=private_group&epoch=1')->assertOk()->json('data'))->firstWhere('id', $joined);
    expect($target['can_transfer_to'])->toBeTrue()->and($target['can_remove'])->toBeTrue();
    $this->patchJson($url, ['kind' => 'private_group', 'roster_version' => 3, 'epoch' => 1, 'name' => 'Synthetic Renamed'])->assertOk()->assertJsonPath('roster_version', 4);
    $this->postJson($url.'/transfer', ['kind' => 'private_group', 'roster_version' => 4, 'epoch' => 1, 'target_participant' => $joined, 'target_epoch' => 1])->assertOk()->assertJsonPath('roster_version', 5);
    $this->postJson($url.'/leave', ['kind' => 'private_group', 'roster_version' => 5, 'epoch' => 1])->assertOk()->assertJsonPath('roster_version', 6);
    $this->actingAs($recipient, 'web')->withSession(spacesRuntimeSession($recipient));
    $this->postJson($url.'/archive', ['kind' => 'private_group', 'roster_version' => 6, 'epoch' => 1])->assertOk()->assertJsonPath('roster_version', 7);
    $this->getJson($url.'/members?kind=private_group&epoch=1')->assertNotFound();
    // A policy-only change seals old epochs but can be explicitly re-admitted without losing the current manager.
    DB::table('chat_spaces')->where('id', $private)->update(['last_sequence' => 7]);
    DB::table('settings_revisions')->where('domain', 'chat')->increment('version');
    $this->actingAs($manager, 'web')->withSession(spacesRuntimeSession($manager));
    $entry = collect($this->getJson($base)->assertOk()->json('data'))->firstWhere('id', $private);
    expect($entry['name'])->toBe('Private channel')->and($entry['can_readmit'])->toBeTrue()->and($entry['can_manage'])->toBeFalse();
    $readmit = ['kind' => 'channel', 'roster_version' => 3, 'previous_epoch' => 1, 'confirmed' => true];
    $this->postJson($privateUrl.'/readmit', $readmit)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson($privateUrl.'/readmit', $readmit)->assertOk()->assertJsonPath('epoch', 2)->assertJsonPath('roster_version', 4);
    $entry = collect($this->getJson($base)->assertOk()->json('data'))->firstWhere('id', $private);
    expect($entry['name'])->toBe('Synthetic Private Channel')->and($entry['can_manage'])->toBeTrue();
    expect((int) DB::table('chat_space_participants')->where('space_id', $private)->where('role', 'manager')->value('joined_after_sequence'))->toBe(7);
    $recipient->increment('access_revision');
    $this->actingAs($recipient->fresh(), 'web')->withSession([...spacesRuntimeSession($recipient->fresh()), 'auth.password_confirmed_at' => now()->timestamp]);
    expect(collect($this->getJson($base)->assertOk()->json('data'))->contains('id', $private))->toBeFalse();
    $this->postJson($privateUrl.'/readmit', [...$readmit, 'roster_version' => 4])->assertNotFound();
});

it('dispatches only a neutral committed space signal to exact current recipient sessions and suppresses stale epochs', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams OFF is direct-only.');
    }
    setForceMfaFixture(false);
    config([
        'session.driver' => 'database', 'session.encrypt' => false, 'realtime.enabled' => true,
        'broadcasting.default' => 'reverb', 'broadcasting.connections.reverb.app_id' => 'fixture-app',
        'broadcasting.connections.reverb.key' => 'fixture-key', 'broadcasting.connections.reverb.secret' => 'fixture-secret',
    ]);
    app('session')->forgetDrivers();
    Queue::fake();
    $source = new class implements ChatKeySource
    {
        private ChatKeyRing $key;

        public function __construct()
        {
            $this->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'realtime', ['realtime' => base64_encode(random_bytes(32))]);
        }

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    DB::transaction(fn () => app(AddonPermissions::class)->register(AddonKey::Chat));
    setRuntimeFixture('chat', ['enabled' => true, 'team_channels_enabled' => true, 'edit_window_minutes' => 15]);
    $team = Team::create(['name' => 'Synthetic space realtime'])->refresh();
    $outside = Team::create(['name' => 'Unrelated synthetic team'])->refresh();
    $author = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.send', 'team.chat.channels.view', 'team.chat.channels.send']);
    $peer = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.channels.view']);
    $late = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.channels.view']);
    $outsider = spacesRuntimeActor($outside, ['team.chat.view', 'team.chat.channels.view']);
    $peerSession = str_repeat('a', 40);
    foreach ([[$peer, $peerSession, true], [$peer, str_repeat('b', 40), false], [$late, str_repeat('c', 40), true], [$outsider, str_repeat('d', 40), true]] as [$user, $session, $valid]) {
        DB::table('sessions')->insert([
            'id' => $session, 'user_id' => $user->id, 'last_activity' => now()->timestamp,
            'payload' => base64_encode(json_encode([Auth::guard('web')->getName() => $user->id, 'portal.credential_proof' => $valid ? app(PortalSession::class)->credentialFingerprint($user) : 'stale'], JSON_THROW_ON_ERROR)),
        ]);
    }
    $space = DB::table('chat_default_channels')->where('team_id', $team->id)->value('channel_id');
    $url = '/api/v1/workspace/'.$team->id.'/chat/spaces/'.$space;
    $this->actingAs($author, 'web')->withSession(spacesRuntimeSession($author));
    $this->postJson($url.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertOk();
    $this->actingAs($peer, 'web')->withSession(spacesRuntimeSession($peer));
    $this->postJson($url.'/join', ['roster_version' => 2, 'previous_epoch' => null])->assertOk();
    $this->actingAs($author, 'web')->withSession(spacesRuntimeSession($author));
    $input = ['kind' => 'channel', 'epoch' => 1, 'operation_id' => (string) Str::uuid7(), 'body' => 'Synthetic message must not reach job payload'];
    DB::beginTransaction();
    $this->postJson($url.'/messages', $input)->assertCreated();
    Queue::assertNotPushed(SendChatSpaceInvalidation::class);
    DB::rollBack();
    Queue::assertNotPushed(SendChatSpaceInvalidation::class);
    $message = $this->postJson($url.'/messages', $input)->assertCreated()->json('message_id');
    Queue::assertPushed(SendChatSpaceInvalidation::class, 1);
    $job = Queue::pushed(SendChatSpaceInvalidation::class)->first();
    expect(serialize($job))->not->toContain($input['body']);
    $this->postJson($url.'/messages', $input)->assertOk();
    Queue::assertPushed(SendChatSpaceInvalidation::class, 1);
    $this->actingAs($late, 'web')->withSession(spacesRuntimeSession($late));
    $this->postJson($url.'/join', ['roster_version' => 3, 'previous_epoch' => null])->assertOk();
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->once()->with([Invalidation::channel($peer, $peerSession)], 'portal.invalidate', ['topic' => 'chat']);
    Broadcast::shouldReceive('connection')->once()->with('reverb')->andReturn($broadcaster);
    app()->call([$job, 'handle']);
    DB::table('users')->where('id', $peer->id)->increment('access_revision');
    app()->call([$job, 'handle']);
    $this->actingAs($author, 'web')->withSession(spacesRuntimeSession($author));
    $this->patchJson($url.'/messages/'.$message, ['kind' => 'channel', 'epoch' => 1, 'version' => 1, 'operation_id' => (string) Str::uuid7(), 'body' => 'Synthetic edit'])->assertOk();
    Queue::assertPushed(SendChatSpaceInvalidation::class, 2);
    app()->call([$job, 'handle']); // superseded.
    app()->call([Queue::pushed(SendChatSpaceInvalidation::class)->last(), 'handle']); // stale peer, late recipient had never seen original.
});

it('keeps space typing ephemeral, exact current participants only, and expires or clears without touching background sessions', function (): void {
    $this->travelTo(now()->startOfSecond());
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams OFF is direct-only.');
    }
    setForceMfaFixture(false);
    config(['session.driver' => 'database', 'session.encrypt' => false, 'realtime.enabled' => false]);
    app('session')->forgetDrivers();
    $source = new class implements ChatKeySource
    {
        private ChatKeyRing $key;

        public function __construct()
        {
            $this->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'typing', ['typing' => base64_encode(random_bytes(32))]);
        }

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    DB::transaction(fn () => app(AddonPermissions::class)->register(AddonKey::Chat));
    setRuntimeFixture('chat', ['enabled' => true, 'team_channels_enabled' => true]);
    $team = Team::create(['name' => 'Synthetic typing room'])->refresh();
    $other = Team::create(['name' => 'Other typing room'])->refresh();
    $author = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.send', 'team.chat.channels.view', 'team.chat.channels.send']);
    $viewer = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.channels.view']);
    $outside = spacesRuntimeActor($other, ['team.chat.view', 'team.chat.channels.view']);
    $guard = Auth::guard('web')->getName();
    $space = DB::table('chat_default_channels')->where('team_id', $team->id)->value('channel_id');
    $base = '/api/v1/workspace/'.$team->id.'/chat/spaces/'.$space;
    $this->actingAs($viewer, 'web')->withSession([$guard => $viewer->id, ...spacesRuntimeSession($viewer)]);
    $this->postJson($base.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertOk();
    $this->actingAs($author, 'web')->withSession([$guard => $author->id, ...spacesRuntimeSession($author)]);
    $this->postJson($base.'/join', ['roster_version' => 2, 'previous_epoch' => null])->assertOk();
    $url = $base.'/typing';
    $input = ['kind' => 'channel', 'epoch' => 1, 'client_id' => (string) Str::uuid(), 'active' => true];
    $this->postJson($url, $input)->assertNoContent();
    $this->postJson($url, [...$input, 'body' => 'Never permitted'])->assertUnprocessable();
    config([
        'realtime.enabled' => true, 'realtime.presence_enabled' => true, 'realtime.presence_store' => 'array',
        'app.url' => 'http://localhost:5173', 'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app', 'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret', 'broadcasting.connections.reverb.options.host' => '127.0.0.1',
        'broadcasting.connections.reverb.options.port' => 8080, 'broadcasting.connections.reverb.options.scheme' => 'http',
        'realtime.public_host' => null, 'realtime.public_port' => null, 'realtime.public_scheme' => null, 'realtime.public_path' => '',
    ]);
    Queue::fake();
    $authorSession = session()->getId();
    $viewerSession = Str::random(40);
    $outsideSession = Str::random(40);
    foreach ([[$author, $authorSession], [$viewer, $viewerSession], [$outside, $outsideSession]] as [$account, $sid]) {
        DB::table('sessions')->updateOrInsert(['id' => $sid], ['user_id' => $account->id, 'payload' => base64_encode(json_encode([$guard => $account->id, ...spacesRuntimeSession($account)], JSON_THROW_ON_ERROR)), 'last_activity' => now()->timestamp]);
    }
    $this->withCredentials()->withCookie(config('session.cookie'), $authorSession)->postJson($url, $input)->assertNoContent();
    $this->getJson($url.'?kind=channel&epoch=1')->assertOk()->assertJsonPath('typing_count', 0);
    DB::table('sessions')->where('id', $authorSession)->update(['user_id' => $author->id, 'payload' => base64_encode(json_encode([$guard => $author->id, ...spacesRuntimeSession($author)], JSON_THROW_ON_ERROR))]);
    session()->setId($viewerSession);
    $this->actingAs($viewer, 'web')->withSession([$guard => $viewer->id, ...spacesRuntimeSession($viewer)])->withCookie(config('session.cookie'), $viewerSession);
    $last = DB::table('sessions')->where('id', $viewerSession)->value('last_activity');
    $this->travel(2)->seconds();
    $this->getJson($url.'?kind=channel&epoch=1')->assertOk()->assertJsonPath('typing_count', 1)
        ->assertJsonPath('names.0', $author->name)->assertJsonPath('expires_in_ms', 3000);
    expect(DB::table('sessions')->where('id', $viewerSession)->value('last_activity'))->toBe($last);
    $this->postJson($url, $input)->assertNotFound(); // view-only cannot signal
    session()->setId($outsideSession);
    $this->actingAs($outside, 'web')->withSession([$guard => $outside->id, ...spacesRuntimeSession($outside)])->withCookie(config('session.cookie'), $outsideSession);
    $this->getJson($url.'?kind=channel&epoch=1')->assertNotFound();
    session()->setId($viewerSession);
    $this->actingAs($viewer, 'web')->withSession([$guard => $viewer->id, ...spacesRuntimeSession($viewer)])->withCookie(config('session.cookie'), $viewerSession);
    $this->travel(4)->seconds();
    $this->getJson($url.'?kind=channel&epoch=1')->assertOk()->assertExactJson(['typing_count' => 0, 'names' => [], 'expires_in_ms' => 0]);
    expect(DB::table('chat_space_messages')->count())->toBe(0);
    $this->travelBack();
});

it('dispatches space push once only to the exact current opted-in recipient device and suppresses revoked consent', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams OFF is direct-only.');
    }
    setForceMfaFixture(false);
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'session.encrypt' => false, 'realtime.enabled' => false, 'webpush.enabled' => true,
        'webpush.subject' => 'mailto:fixture@example.test', 'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
    app('session')->forgetDrivers();
    Queue::fake();
    $source = new class implements ChatKeySource
    {
        private ChatKeyRing $key;

        public function __construct()
        {
            $this->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'space-push', ['space-push' => base64_encode(random_bytes(32))]);
        }

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    DB::transaction(fn () => app(AddonPermissions::class)->register(AddonKey::Chat));
    setRuntimeFixture('chat', ['enabled' => true, 'team_channels_enabled' => true, 'push_allowed' => true, 'notification_category' => 'all_messages']);
    $team = Team::create(['name' => 'Synthetic space push'])->refresh();
    $sender = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.send', 'team.chat.channels.view', 'team.chat.channels.send']);
    $peer = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.channels.view']);
    $unsubscribed = spacesRuntimeActor($team, ['team.chat.view', 'team.chat.channels.view']);
    $id = DB::table('chat_default_channels')->where('team_id', $team->id)->value('channel_id');
    $url = '/api/v1/workspace/'.$team->id.'/chat/spaces/'.$id;
    $this->actingAs($sender, 'web')->withSession(spacesRuntimeSession($sender));
    $this->postJson($url.'/join', ['roster_version' => 1, 'previous_epoch' => null])->assertOk();
    $this->actingAs($peer, 'web')->withSession(spacesRuntimeSession($peer));
    $this->postJson($url.'/join', ['roster_version' => 2, 'previous_epoch' => null])->assertOk();
    // Current canonical default category is ON, but a device remains explicit. Exercise opt-out then opt-in CAS.
    $this->patchJson('/api/v1/account/notification-preferences', ['account_id' => (string) $peer->id, 'version' => 1, 'changes' => [['category' => 'chat', 'channel' => 'browser_push', 'enabled' => false]]])->assertOk()->assertJsonPath('version', 2);
    $this->patchJson('/api/v1/account/notification-preferences', ['account_id' => (string) $peer->id, 'version' => 2, 'changes' => [['category' => 'chat', 'channel' => 'browser_push', 'enabled' => true]]])->assertOk()->assertJsonPath('version', 3);
    $peer->refresh();
    $sid = Str::random(40);
    DB::table('sessions')->insert(['id' => $sid, 'user_id' => $peer->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $req = Request::create('/synthetic');
    $session = new Store('space-notice-fixture', new ArraySessionHandler(120), $sid);
    $session->start();
    $session->put('portal.credential_proof', app(PortalSession::class)->credentialFingerprint($peer));
    $req->setLaravelSession($session);
    app(PushSubscriptions::class)->register($peer, $req, ['endpoint' => 'https://fcm.googleapis.com/fcm/send/fixture-space', 'keys' => ['p256dh' => $keys['publicKey'], 'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=')]]);
    $this->actingAs($unsubscribed, 'web')->withSession(spacesRuntimeSession($unsubscribed));
    $this->postJson($url.'/join', ['roster_version' => 3, 'previous_epoch' => null])->assertOk();
    $this->actingAs($sender, 'web')->withSession(spacesRuntimeSession($sender));
    $input = ['kind' => 'channel', 'epoch' => 1, 'operation_id' => (string) Str::uuid7(), 'body' => 'Synthetic secret space sample'];
    $message = $this->postJson($url.'/messages', $input)->assertCreated()->json('message_id');
    $this->postJson($url.'/messages', $input)->assertOk()->assertJsonPath('replayed', true);
    $rows = DB::table('chat_space_notice_sources')->where('message_id', $message)->get();
    expect($rows)->toHaveCount(2);
    $notice = $rows->firstWhere('user_id', $peer->id);
    expect((int) $notice->push_preference_version)->toBe(3)->and($rows->firstWhere('user_id', $unsubscribed->id)->push_preference_version)->toBeNull();
    Queue::assertPushed(SendAccountNoticePush::class, 1);
    expect(app(ChatNoticeDelivery::class)->allowed($peer, $notice->notice_id))->toBeTrue()->and(app(ChatNoticeDelivery::class)->allowed($unsubscribed, $notice->notice_id))->toBeFalse();
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    expect($delivery->calls)->toBe(1);
    $this->actingAs($peer, 'web')->withSession(spacesRuntimeSession($peer));
    $this->patchJson('/api/v1/account/notification-preferences', ['account_id' => (string) $peer->id, 'version' => 3, 'changes' => [['category' => 'chat', 'channel' => 'browser_push', 'enabled' => false]]])->assertOk();
    expect(app(ChatNoticeDelivery::class)->allowed($peer, $notice->notice_id))->toBeFalse();
});
