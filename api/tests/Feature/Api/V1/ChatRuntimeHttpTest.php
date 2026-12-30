<?php

use App\Access\PermissionCatalog;
use App\Auth\PortalSession;
use App\Chat\Crypto\ChatFileKeySource;
use App\Chat\Crypto\ChatKeyRing;
use App\Chat\Crypto\ChatKeySource;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Jobs\SendChatInvalidation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\Realtime\Invalidation;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
    config(['chat.key_file' => null, 'realtime.enabled' => false, 'webpush.enabled' => false]);
});

function chatHttpFixtureRing(): ChatKeyRing
{
    return ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'chat-test-v1', ['chat-test-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
}

function chatHttpSession(User $user): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)];
}

function chatHttpManager(): User
{
    $user = User::factory()->create(['password' => Hash::make('Synthetic-chat-only-42')]);
    $user->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'modules.view', 'settings.chat.view', 'settings.chat.manage', 'settings.chat.activate']);

    return $user->refresh();
}

/** Synthetic explicit participant grants only, never an actual product grant workflow. */
function chatHttpParticipant(User $user, ?Team $team, bool $send): string
{
    if ($team === null) {
        $user->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'chat.view', ...($send ? ['chat.send', 'chat.dm.create'] : [])]);

        return (string) $user->id;
    }
    $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => false]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Synthetic chat '.$user->id, 'active' => true]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $member->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    foreach (['team.chat.view', ...($send ? ['team.chat.send', 'team.chat.dm.create'] : [])] as $permission) {
        DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => $permission]);
    }

    return (string) $member->id;
}

it('only registers supported permission definitions explicitly, leaves historical catalog and assignments untouched, and unavailable key blocks activation', function (): void {
    $legacy = array_keys(PermissionCatalog::availableGlobal());
    $direct = DB::table('model_has_permissions')->count();
    $roleGrants = DB::table('role_has_permissions')->count();
    $this->artisan('app:chat:register-permissions')->assertFailed();
    expect(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse();
    $this->artisan('app:chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $this->artisan('app:chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $definitions = app(AddonPermissions::class)->application(AddonKey::Chat);
    expect(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeTrue()
        ->and(array_keys(PermissionCatalog::availableGlobal()))->toBe($legacy)
        ->and(DB::table('model_has_permissions')->count())->toBe($direct)->and(DB::table('role_has_permissions')->count())->toBe($roleGrants)
        ->and($definitions)->not->toContain('chat.oversight.content', 'teams.chat.channels.manage');
    $manager = chatHttpManager();
    $this->actingAs($manager, 'web')->withSession(chatHttpSession($manager));
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.0.key', 'chat')->assertJsonPath('addons.0.state', 'disabled')
        ->assertJsonPath('addons.0.deployment_available', false)->assertJsonPath('addons.0.can_activate', false);
    $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertUnprocessable();
});

it('uses actual canonical review and fresh proof for synthetic direct HTTP flows, denies unrelated peers, stale cursors and revoked policy', function (): void {
    $source = new class(chatHttpFixtureRing()) implements ChatKeySource
    {
        public function __construct(public ?ChatKeyRing $current) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->current;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    $this->artisan('app:chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $incomplete = User::factory()->create();
    $incomplete->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'modules.view', 'settings.chat.view', 'settings.chat.activate']);
    $this->actingAs($incomplete->refresh(), 'web')->withSession(chatHttpSession($incomplete));
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.0.deployment_available', true)->assertJsonPath('addons.0.can_activate', false);
    $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertForbidden();
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => str_repeat('a', 64)])->assertForbidden();
    $manager = chatHttpManager();
    $this->actingAs($manager, 'web')->withSession(chatHttpSession($manager));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('chat_access.settings', true)->assertJsonPath('chat_access.application', false)->assertJsonCount(0, 'chat_access.teams');
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.0.state', 'disabled')->assertJsonPath('addons.0.deployment_available', true)->assertJsonPath('addons.0.can_activate', true);
    $review = $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $input = ['enabled' => true, 'policy_version' => 1, 'review_token' => $review];
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', $input)->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', $input)->assertOk()->assertJsonPath('enabled', true)->assertJsonPath('policy_version', 2);
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', $input)->assertConflict();
    $team = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic chat HTTP', 'description' => 'Fixture']) : null;
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $actor = User::factory()->create();
    $peer = User::factory()->create(['name' => 'Synthetic Peer']);
    $outside = User::factory()->create();
    $actorId = chatHttpParticipant($actor, $team, true);
    $peerId = chatHttpParticipant($peer, $team, false);
    chatHttpParticipant($outside, $team, false);
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $session = $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('chat_access.application', $team === null)->assertJsonPath('chat_access.settings', false);
    if ($team !== null) {
        $session->assertJsonPath('chat_access.teams.0', $team->id);
    }
    $this->getJson('/api/v1/settings/modules/chat')->assertForbidden();
    $this->getJson($base.'/direct-recipients?search=Synthetic%20Peer')->assertOk()->assertJsonCount(1, 'recipients')->assertJsonPath('recipients.0.identity', $peerId)->assertJsonMissingPath('recipients.0.email');
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonCount(0, 'conversations')->assertJsonPath('can_start', true);
    $this->postJson($base.'/direct-conversations', ['peer_identity' => $actorId])->assertNotFound();
    $created = $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerId])->assertCreated()->assertHeader('Cache-Control', 'no-store, private')->json();
    $conversation = $created['conversation_id'];
    $path = $base.'/direct-conversations/'.$conversation.'/messages';
    $readmit = $base.'/direct-conversations/'.$conversation.'/readmit';
    $this->getJson($base.'/direct-conversations?search=NoMatchingPeer&focus='.$conversation)->assertOk()->assertJsonCount(0, 'conversations')->assertJsonPath('focused.conversation_id', $conversation)->assertJsonPath('focused.epoch', 1)->assertJsonMissingPath('focused.body');
    $this->getJson($base.'/direct-recipients?focus='.$conversation)->assertUnprocessable();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonCount(1, 'conversations')->assertJsonPath('conversations.0.conversation_id', $conversation)->assertJsonPath('conversations.0.requires_readmission', false);
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => true])->assertConflict();
    $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerId])->assertOk()->assertJsonPath('conversation_id', $conversation)->assertJsonPath('created', false);
    $message = ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => '  Synthetic HTTP text  '];
    $receipt = $this->postJson($path, $message)->assertCreated()->assertJsonPath('sequence', 1)->json();
    $this->postJson($path, $message)->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('message_id', $receipt['message_id']);
    $this->postJson($path, [...$message, 'body' => 'Different'])->assertConflict();
    $this->postJson($path, ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'Synthetic next'])->assertCreated();
    $page = $this->getJson($path.'?epoch=1&limit=1')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('messages.0.body', 'Synthetic next')->json();
    $this->getJson($path.'?'.http_build_query(['epoch' => 1, 'limit' => 1, 'cursor' => $page['next_cursor']]))->assertOk()->assertJsonPath('messages.0.body', '  Synthetic HTTP text  ');
    expect($page['messages'][0]['can_edit'])->toBeTrue()->and($page['messages'][0]['can_delete'])->toBeTrue();
    $messagePath = $path.'/'.$receipt['message_id'];
    $editing = ['epoch' => 1, 'version' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => '  Synthetic edited  '];
    $this->patchJson($messagePath, $editing)->assertOk()->assertJsonPath('result_version', 2)->assertJsonPath('result_state', 'active')->assertJsonPath('replayed', false);
    $this->patchJson($messagePath, $editing)->assertOk()->assertJsonPath('replayed', true);
    $this->patchJson($messagePath, [...$editing, 'body' => 'Different'])->assertConflict();
    $this->patchJson($messagePath, [...$editing, 'operation_id' => (string) Str::uuid7(now())])->assertConflict();
    $this->getJson($path.'?epoch=1')->assertOk()->assertJsonPath('messages.0.body', '  Synthetic edited  ')->assertJsonPath('messages.0.version', 2);
    $deleting = ['epoch' => 1, 'version' => 2, 'operation_id' => (string) Str::uuid7(now())];
    $this->deleteJson($messagePath, $deleting)->assertOk()->assertJsonPath('result_version', 3)->assertJsonPath('result_state', 'deleted');
    $this->deleteJson($messagePath, $deleting)->assertOk()->assertJsonPath('replayed', true);
    $this->patchJson($messagePath, $editing)->assertOk()->assertJsonPath('result_version', 2)->assertJsonPath('replayed', true);
    $this->postJson($path, $message)->assertOk()->assertJsonPath('message_id', $receipt['message_id'])->assertJsonPath('replayed', true);
    $this->getJson($path.'?epoch=1')->assertOk()->assertJsonPath('messages.0.state', 'deleted')->assertJsonMissingPath('messages.0.body')->assertJsonMissingPath('messages.0.can_edit');
    $this->actingAs($peer->refresh(), 'web')->withSession(chatHttpSession($peer));
    $this->getJson($base.'/direct-recipients')->assertNotFound();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('can_start', false)->assertJsonPath('conversations.0.requires_readmission', false);
    $this->getJson($path.'?epoch=1')->assertOk()->assertJsonCount(2, 'messages')->assertJsonPath('messages.1.can_edit', false)->assertJsonPath('messages.1.can_delete', false);
    $this->deleteJson($messagePath, ['epoch' => 1, 'version' => 3, 'operation_id' => (string) Str::uuid7(now())])->assertNotFound();
    $this->getJson($path.'?'.http_build_query(['epoch' => 1, 'cursor' => $page['next_cursor']]))->assertUnprocessable();
    $this->postJson($path, ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'Cannot send'])->assertNotFound();
    $this->actingAs($outside->refresh(), 'web')->withSession(chatHttpSession($outside));
    $this->getJson($path.'?epoch=1')->assertNotFound();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonCount(0, 'conversations');
    $this->getJson($base.'/direct-conversations?focus='.$conversation)->assertOk()->assertJsonCount(0, 'conversations')->assertJsonPath('focused', null);
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => true])->assertNotFound();
    DB::table('users')->where('id', $actor->id)->increment('access_revision');
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.requires_readmission', true);
    $this->getJson($path.'?epoch=1')->assertConflict();
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => false])->assertUnprocessable();
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => true])->assertOk()->assertJsonPath('epoch', 2);
    $this->getJson($path.'?epoch=2')->assertOk()->assertJsonCount(0, 'messages');
    $this->getJson($path.'?epoch=1')->assertConflict();
    expect(DB::table('chat_messages')->count())->toBe(2);
    // Loss of configured key makes an otherwise enabled direct runtime unavailable, no plaintext fallback.
    $source->current = null;
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $this->getJson($path.'?epoch=1')->assertNotFound();
    $this->actingAs($manager->refresh(), 'web')->withSession(chatHttpSession($manager));
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.0.deployment_available', false)->assertJsonPath('addons.0.can_activate', true);
    $disable = $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => false, 'policy_version' => 2])->assertOk()->json('token');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', ['enabled' => false, 'policy_version' => 2, 'review_token' => $disable])->assertOk()->assertJsonPath('enabled', false);
    $settings = $this->getJson('/api/v1/settings/modules/chat')->assertOk()->assertJsonPath('descriptor.policy_version', 3)->assertJsonPath('descriptor.state', 'disabled')->assertJsonPath('can_manage', true)->json('policy');
    $this->postJson('/api/v1/settings/modules/chat/review', ['version' => 3, 'policy' => $settings])->assertConflict();
    $settings['retention_days'] = $settings['retention_days'] === 30 ? 31 : 30;
    $input = ['version' => 3, 'policy' => $settings];
    $token = $this->postJson('/api/v1/settings/modules/chat/review', $input)->assertOk()->json('token');
    $this->postJson('/api/v1/settings/modules/chat/commit', [...$input, 'review_token' => $token])->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
    $this->postJson('/api/v1/settings/modules/chat/commit', [...$input, 'review_token' => $token])->assertOk()->assertJsonPath('descriptor.policy_version', 4)->assertJsonPath('policy.retention_days', $settings['retention_days'])->assertJsonPath('descriptor.state', 'disabled');
    $this->postJson('/api/v1/settings/modules/chat/commit', [...$input, 'review_token' => $token])->assertConflict();
    expect(DB::table('chat_messages')->count())->toBe(2);
});

it('accepts only a protected external synthetic key file and fails closed on exposed mode or malformed material', function (): void {
    $file = tempnam(sys_get_temp_dir(), 'chat-key-fixture-');
    $path = realpath($file);
    try {
        file_put_contents($path, json_encode(['namespace' => (string) Str::uuid7(), 'active_key_version' => 'fixture-key', 'keys' => ['fixture-key' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]], JSON_THROW_ON_ERROR));
        chmod($path, 0600);
        clearstatcache(true, $path);
        config(['chat.key_file' => $path]);
        $source = new ChatFileKeySource;
        expect($source->ring()?->activeKeyVersion())->toBe('fixture-key');
        chmod($path, 0644);
        clearstatcache(true, $path);
        expect($source->ring())->toBeNull();
        chmod($path, 0600);
        file_put_contents($path, 'invalid synthetic key file');
        clearstatcache(true, $path);
        expect($source->ring())->toBeNull();
    } finally {
        unlink($path);
    }
});

it('sends only committed neutral Chat invalidations to exact current peer sessions and suppresses stale delivery', function (): void {
    $source = new class(chatHttpFixtureRing()) implements ChatKeySource
    {
        public function __construct(private readonly ChatKeyRing $key) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    $this->artisan('app:chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    setRuntimeFixture('chat', ['enabled' => true]);
    config([
        'session.driver' => 'database', 'session.encrypt' => false, 'realtime.enabled' => true,
        'broadcasting.default' => 'reverb', 'broadcasting.connections.reverb.app_id' => 'fixture-app',
        'broadcasting.connections.reverb.key' => 'fixture-key', 'broadcasting.connections.reverb.secret' => 'fixture-secret',
    ]);
    app('session')->forgetDrivers();
    Queue::fake();
    $team = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Realtime synthetic team', 'active' => true]) : null;
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $actor = User::factory()->create();
    $peer = User::factory()->create();
    $outsider = User::factory()->create();
    chatHttpParticipant($actor, $team, true);
    $peerIdentity = chatHttpParticipant($peer, $team, false);
    chatHttpParticipant($outsider, $team, true);
    $peerSession = str_repeat('a', 40);
    foreach ([[$peer, $peerSession, true, now()->timestamp], [$peer, str_repeat('b', 40), false, now()->timestamp], [$peer, str_repeat('c', 40), true, now()->subDays(2)->timestamp], [$outsider, str_repeat('d', 40), true, now()->timestamp]] as [$user, $id, $valid, $activity]) {
        DB::table('sessions')->insert([
            'id' => $id, 'user_id' => $user->id, 'last_activity' => $activity,
            'payload' => base64_encode(json_encode([Auth::guard('web')->getName() => $user->id, 'portal.credential_proof' => $valid ? app(PortalSession::class)->credentialFingerprint($user) : 'stale'], JSON_THROW_ON_ERROR)),
        ]);
    }
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $conversation = $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerIdentity])->assertCreated()->json('conversation_id');
    $path = $base.'/direct-conversations/'.$conversation.'/messages';
    $operation = ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'Fictional message body, must never be dispatched'];
    DB::beginTransaction();
    $this->postJson($path, $operation)->assertCreated();
    Queue::assertNotPushed(SendChatInvalidation::class);
    DB::rollBack();
    Queue::assertNotPushed(SendChatInvalidation::class);
    $receipt = $this->postJson($path, $operation)->assertCreated()->json();
    Queue::assertPushed(SendChatInvalidation::class, 1);
    $job = Queue::pushed(SendChatInvalidation::class)->first();
    expect(serialize($job))->not->toContain($operation['body']);
    $this->postJson($path, $operation)->assertOk()->assertJsonPath('replayed', true);
    Queue::assertPushed(SendChatInvalidation::class, 1);
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->twice()->with([Invalidation::channel($peer, $peerSession)], 'portal.invalidate', ['topic' => 'chat']);
    Broadcast::shouldReceive('connection')->twice()->with('reverb')->andReturn($broadcaster);
    app()->call([$job, 'handle']);
    $message = $path.'/'.$receipt['message_id'];
    $edit = ['epoch' => 1, 'version' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'Edited fictional body'];
    $this->patchJson($message, $edit)->assertOk();
    $this->patchJson($message, $edit)->assertOk()->assertJsonPath('replayed', true);
    Queue::assertPushed(SendChatInvalidation::class, 2);
    app()->call([$job, 'handle']); // superseded message version
    $latest = Queue::pushed(SendChatInvalidation::class)->last();
    expect(serialize($latest))->not->toContain($edit['body']);
    app()->call([$latest, 'handle']);
    $delete = ['epoch' => 1, 'version' => 2, 'operation_id' => (string) Str::uuid7(now())];
    $this->deleteJson($message, $delete)->assertOk();
    $this->deleteJson($message, $delete)->assertOk()->assertJsonPath('replayed', true);
    Queue::assertPushed(SendChatInvalidation::class, 3);
    $deletion = Queue::pushed(SendChatInvalidation::class)->last();
    DB::table('users')->where('id', $peer->id)->increment('access_revision');
    app()->call([$deletion, 'handle']); // old peer generation suppressed
    setRuntimeFixture('chat', ['enabled' => false]);
    app()->call([$deletion, 'handle']);
    $this->travel(61)->seconds();
    app()->call([$deletion, 'handle']);
    $this->travelBack();
});
