<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Jobs\SendAccountNoticePush;
use App\Jobs\SendChatInvalidation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\PermissionCatalog;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Services\Chat\ChatNoticeAccess;
use App\Services\Chat\ChatRetentionPruner;
use App\Services\Chat\Crypto\ChatFileKeySource;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Chat\DirectTypingCache;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Notifications\Push\ChatNoticeDelivery;
use App\Services\Notifications\Push\ForegroundNoticeDelivery;
use App\Services\Notifications\Push\NativeNoticeContent;
use App\Services\Notifications\Push\PushDelivery;
use App\Services\Notifications\PushSubscriptions;
use App\Services\Realtime\Invalidation;
use App\Services\Realtime\Presence;
use App\Services\Realtime\RealtimeSession;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;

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
    $this->artisan('chat:register-permissions')->assertFailed();
    expect(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse();
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $definitions = app(AddonPermissions::class)->application(AddonKey::Chat);
    expect(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeTrue()
        ->and(array_keys(PermissionCatalog::availableGlobal()))->toBe($legacy)
        ->and(DB::table('model_has_permissions')->count())->toBe($direct)->and(DB::table('role_has_permissions')->count())->toBe($roleGrants)
        ->and($definitions)->not->toContain('chat.oversight.content');
    expect(in_array('teams.chat.channels.manage', $definitions, true))->toBe(app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace);
    $manager = chatHttpManager();
    $this->actingAs($manager, 'web')->withSession(chatHttpSession($manager));
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.1.key', 'chat')->assertJsonPath('addons.1.state', 'disabled')
        ->assertJsonPath('addons.1.deployment_available', false)->assertJsonPath('addons.1.can_activate', false);
    $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertUnprocessable();
});

it('projects only live admitted direct peer presence at bounded directory and focused reads without recipient discovery', function (): void {
    config(['session.driver' => 'database', 'session.encrypt' => false]);
    app('session')->forgetDrivers();
    $source = new class(chatHttpFixtureRing()) implements ChatKeySource
    {
        public function __construct(private readonly ChatKeyRing $current) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->current;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $manager = chatHttpManager();
    $this->actingAs($manager, 'web')->withSession(chatHttpSession($manager));
    $review = $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $review])->assertOk();
    $team = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic presence scope']) : null;
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $actor = User::factory()->create();
    $peer = User::factory()->create(['name' => 'Synthetic Presence Peer']);
    $outside = User::factory()->create();
    chatHttpParticipant($actor, $team, true);
    $peerId = chatHttpParticipant($peer, $team, false);
    chatHttpParticipant($outside, $team, false);
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $conversation = $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerId])->assertCreated()->json('conversation_id');
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonMissingPath('conversations.0.presence');
    config([
        'realtime.enabled' => true, 'realtime.presence_enabled' => true, 'realtime.presence_store' => 'array',
        'app.url' => 'http://localhost:5173', 'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app', 'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret', 'broadcasting.connections.reverb.options.host' => '127.0.0.1',
        'broadcasting.connections.reverb.options.port' => 8080, 'broadcasting.connections.reverb.options.scheme' => 'http',
        'realtime.public_host' => null, 'realtime.public_port' => null, 'realtime.public_scheme' => null, 'realtime.public_path' => '',
    ]);
    Queue::fake();
    $sessionId = Str::random(40);
    $clientId = (string) Str::uuid();
    $peer->refresh();
    DB::table('sessions')->insert(['id' => $sessionId, 'user_id' => $peer->id, 'payload' => base64_encode(json_encode([Auth::guard('web')->getName() => $peer->id, ...chatHttpSession($peer)], JSON_THROW_ON_ERROR)), 'last_activity' => now()->timestamp]);
    $presence = app(Presence::class);
    expect($presence->beat($peer, $sessionId, $clientId, true))->toBeTrue();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.presence', 'online')->assertJsonMissingPath('conversations.0.presence_account_id')->assertJsonMissingPath('conversations.0.last_seen_at');
    $this->getJson($base.'/direct-conversations?search=NoMatchingPeer&focus='.$conversation)->assertOk()->assertJsonPath('focused.presence', 'online')->assertJsonCount(0, 'conversations');
    $this->getJson($base.'/direct-recipients?search=Synthetic%20Presence%20Peer')->assertOk()->assertJsonMissingPath('recipients.0.presence');
    expect($presence->beat($peer, $sessionId, $clientId, false))->toBeTrue();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.presence', 'idle');
    DB::table('sessions')->where('id', $sessionId)->delete();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.presence', 'offline');
    // The read-only peer can receive the actor's exact state without a send grant.
    $this->actingAs($peer->refresh(), 'web')->withSession(chatHttpSession($peer));
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.can_send', false)->assertJsonPath('conversations.0.presence', 'offline');
    $this->actingAs($outside->refresh(), 'web')->withSession(chatHttpSession($outside));
    $this->getJson($base.'/direct-conversations?focus='.$conversation)->assertOk()->assertJsonCount(0, 'conversations')->assertJsonPath('focused', null);
    DB::table('users')->where('id', $peer->id)->increment('access_revision');
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.can_send', false)->assertJsonMissingPath('conversations.0.presence');
    DB::table('users')->where('id', $actor->id)->increment('access_revision');
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.requires_readmission', true)->assertJsonMissingPath('conversations.0.presence');
    expect(DB::table('chat_conversation_messages')->count())->toBe(0);
});

it('exposes only current admitted direct peer typing, expires and denies revoked or unrelated authority', function (): void {
    $this->travelTo(now()->startOfSecond());
    config(['session.driver' => 'database', 'session.encrypt' => false]);
    app('session')->forgetDrivers();
    $source = new class(chatHttpFixtureRing()) implements ChatKeySource
    {
        public function __construct(private readonly ChatKeyRing $current) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->current;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $manager = chatHttpManager();
    $this->actingAs($manager, 'web')->withSession(chatHttpSession($manager));
    $review = $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $review])->assertOk();
    $team = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic typing scope']) : null;
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $actor = User::factory()->create();
    $peer = User::factory()->create();
    $outside = User::factory()->create();
    $actorId = chatHttpParticipant($actor, $team, true);
    $peerId = chatHttpParticipant($peer, $team, true);
    chatHttpParticipant($outside, $team, true);
    $guard = Auth::guard('web')->getName();
    $this->actingAs($actor->refresh(), 'web')->withSession([$guard => $actor->id, ...chatHttpSession($actor)]);
    $conversation = $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerId])->assertCreated()->json('conversation_id');
    $path = $base.'/direct-conversations/'.$conversation.'/typing';
    $clientId = (string) Str::uuid();
    $input = ['epoch' => 1, 'client_id' => $clientId, 'active' => true];
    $this->getJson($path.'?epoch=1')->assertOk()->assertExactJson(['typing' => false, 'expires_in_ms' => 0]);
    $this->postJson($path, $input)->assertNoContent(); // disconnected; no cache hint
    $this->postJson($path, [...$input, 'body' => 'Synthetic not allowed'])->assertUnprocessable();
    config([
        'realtime.enabled' => true, 'realtime.presence_enabled' => true, 'realtime.presence_store' => 'array',
        'app.url' => 'http://localhost:5173', 'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app', 'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret', 'broadcasting.connections.reverb.options.host' => '127.0.0.1',
        'broadcasting.connections.reverb.options.port' => 8080, 'broadcasting.connections.reverb.options.scheme' => 'http',
        'realtime.public_host' => null, 'realtime.public_port' => null, 'realtime.public_scheme' => null, 'realtime.public_path' => '',
    ]);
    Queue::fake();
    $actorSession = session()->getId();
    $peerSession = Str::random(40);
    $outsideSession = Str::random(40);
    foreach ([[$actor, $actorSession], [$peer, $peerSession], [$outside, $outsideSession]] as [$account, $id]) {
        $account->refresh();
        DB::table('sessions')->updateOrInsert(['id' => $id], ['user_id' => $account->id, 'payload' => base64_encode(json_encode([$guard => $account->id, ...chatHttpSession($account)], JSON_THROW_ON_ERROR)), 'last_activity' => now()->timestamp]);
    }
    expect(app(Presence::class)->enabled())->toBeTrue();
    expect(RealtimeSession::admittedState($actor, $actorSession, app(PortalSession::class)))->not->toBeNull();
    expect(RealtimeSession::admittedState($peer, $peerSession, app(PortalSession::class)))->not->toBeNull();
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->once()->with([Invalidation::channel($peer, $peerSession)], 'portal.invalidate', ['topic' => 'chat-typing']);
    Broadcast::shouldReceive('connection')->once()->with('reverb')->andReturn($broadcaster);
    $this->withCredentials()->withCookie(config('session.cookie'), $actorSession)->postJson($path, $input)->assertNoContent();
    expect(session()->getId())->toBe($actorSession);
    expect(RealtimeSession::admittedState($actor, $actorSession, app(PortalSession::class)))->not->toBeNull();
    $this->getJson($path.'?epoch=1')->assertOk()->assertExactJson(['typing' => false, 'expires_in_ms' => 0]); // never own signal
    // actingAs() swaps a synthetic guard while the existing database handler retains its original fixture user; represent the independent browser's persisted account association explicitly.
    DB::table('sessions')->where('id', $actorSession)->update(['user_id' => $actor->id, 'payload' => base64_encode(json_encode([$guard => $actor->id, ...chatHttpSession($actor)], JSON_THROW_ON_ERROR))]);
    $cache = app(DirectTypingCache::class);
    $mode = app(InstallationProfile::class)->verifyMarker();
    $context = $cache->digest(json_encode([$mode->value, $team?->id, $conversation, $actorId, 1, $peerId, 1], JSON_THROW_ON_ERROR));
    expect($cache->sessions((string) $actor->id, $context))->toHaveCount(1);
    session()->setId($peerSession);
    $this->actingAs($peer->refresh(), 'web')->withSession([$guard => $peer->id, ...chatHttpSession($peer)])->withCookie(config('session.cookie'), $peerSession);
    expect(RealtimeSession::admittedState($actor, $actorSession, app(PortalSession::class)))->not->toBeNull();
    $lastActivity = DB::table('sessions')->where('id', $peerSession)->value('last_activity');
    $this->travel(2)->seconds();
    expect($cache->sessions((string) $actor->id, $context))->toHaveCount(1);
    expect(RealtimeSession::admittedState($actor, $actorSession, app(PortalSession::class)))->not->toBeNull();
    expect((string) DB::table('sessions')->where('id', $actorSession)->value('user_id'))->toBe((string) $actor->id);
    $typingRead = $this->getJson($path.'?epoch=1')->assertOk();
    expect(session()->getId())->toBe($peerSession);
    expect(app(PortalSession::class)->user()?->id)->toBe($peer->id);
    $typingRead->assertJsonPath('typing', true)->assertJsonPath('expires_in_ms', 3000);
    expect(DB::table('sessions')->where('id', $peerSession)->value('last_activity'))->toBe($lastActivity);
    session()->setId($outsideSession);
    $this->actingAs($outside->refresh(), 'web')->withSession([$guard => $outside->id, ...chatHttpSession($outside)])->withCookie(config('session.cookie'), $outsideSession);
    $this->getJson($path.'?epoch=1')->assertNotFound();
    $this->postJson($path, $input)->assertNotFound();
    if ($team !== null) {
        $otherTeam = Team::create(['name' => 'Other typing scope']);
        chatHttpParticipant($outside, $otherTeam, true);
        session()->setId($outsideSession);
        $this->actingAs($outside->refresh(), 'web')->withSession([$guard => $outside->id, ...chatHttpSession($outside)]);
        $this->getJson('/api/v1/workspace/'.$otherTeam->id.'/chat/direct-conversations/'.$conversation.'/typing?epoch=1')->assertNotFound();
    }
    session()->setId($peerSession);
    $this->actingAs($peer->refresh(), 'web')->withSession([$guard => $peer->id, ...chatHttpSession($peer)])->withCookie(config('session.cookie'), $peerSession);
    $this->travel(4)->seconds();
    $this->getJson($path.'?epoch=1')->assertOk()->assertExactJson(['typing' => false, 'expires_in_ms' => 0]);
    // Even a still-live cache slot cannot outlast logout or a revoked admission.
    expect($cache->change((string) $actor->id, $context, $actorSession, $clientId, true))->toBeTrue();
    DB::table('sessions')->where('id', $actorSession)->delete();
    $this->getJson($path.'?epoch=1')->assertOk()->assertExactJson(['typing' => false, 'expires_in_ms' => 0]);
    expect($cache->sessions((string) $actor->id, $context))->toHaveCount(1);
    DB::table('users')->where('id', $actor->id)->increment('access_revision');
    $this->getJson($path.'?epoch=1')->assertStatus(409);
    expect(DB::table('chat_conversation_messages')->count())->toBe(0);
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
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $incomplete = User::factory()->create();
    $incomplete->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'modules.view', 'settings.chat.view', 'settings.chat.activate']);
    $this->actingAs($incomplete->refresh(), 'web')->withSession(chatHttpSession($incomplete));
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.1.deployment_available', true)->assertJsonPath('addons.1.can_activate', false);
    $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertForbidden();
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => str_repeat('a', 64)])->assertForbidden();
    $manager = chatHttpManager();
    $this->actingAs($manager, 'web')->withSession(chatHttpSession($manager));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('chat_access.settings', true)->assertJsonPath('chat_access.application', false)->assertJsonCount(0, 'chat_access.teams');
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.1.state', 'disabled')->assertJsonPath('addons.1.deployment_available', true)->assertJsonPath('addons.1.can_activate', true);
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
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonCount(1, 'conversations')->assertJsonPath('conversations.0.conversation_id', $conversation)->assertJsonPath('conversations.0.requires_readmission', false)->assertJsonPath('conversations.0.refresh_on_open', false);
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => true])->assertConflict();
    $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerId])->assertOk()->assertJsonPath('conversation_id', $conversation)->assertJsonPath('created', false);
    $message = ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => '  Synthetic HTTP text  '];
    $receipt = $this->postJson($path, $message)->assertCreated()->assertJsonPath('sequence', 1)->json();
    $this->postJson($path, $message)->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('message_id', $receipt['message_id']);
    $this->postJson($path, [...$message, 'body' => 'Different'])->assertConflict();
    $this->postJson($path, ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'Synthetic next'])->assertCreated();
    expect($this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.recent.unread_count', 0)->json('conversations.0.recent.last_message_at'))->not->toBeNull();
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
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.recent.unread_count', 1)->assertJsonPath('conversations.0.recent.read_sequence', 0)->assertJsonMissingPath('conversations.0.recent.body');
    $this->getJson('/api/v1/account/chat-alerts')->assertOk()->assertJsonPath('unread_count', 1)
        ->assertJsonPath('rooms.0.incoming_sequence', 2)->assertJsonMissingPath('rooms.0.body');

    $readMarker = $base.'/direct-conversations/'.$conversation.'/read';
    $target = ['epoch' => 1, 'message_id' => $page['messages'][0]['id'], 'sequence' => 2];
    $this->postJson($readMarker, [...$target, 'sequence' => 99])->assertUnprocessable();
    $this->postJson($readMarker, [...$target, 'message_id' => $receipt['message_id'], 'sequence' => 1])->assertUnprocessable(); // deleted
    $this->postJson($readMarker, $target)->assertOk()->assertJsonPath('read_sequence', 2)->assertHeader('Cache-Control', 'no-store, private');
    $this->postJson($readMarker, $target)->assertOk()->assertJsonPath('read_sequence', 2);
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.recent.unread_count', 0)->assertJsonPath('conversations.0.recent.read_sequence', 2);
    $this->getJson('/api/v1/account/chat-alerts')->assertOk()->assertJsonPath('unread_count', 0)->assertJsonCount(0, 'rooms');
    $this->deleteJson($messagePath, ['epoch' => 1, 'version' => 3, 'operation_id' => (string) Str::uuid7(now())])->assertNotFound();
    $this->getJson($path.'?'.http_build_query(['epoch' => 1, 'cursor' => $page['next_cursor']]))->assertUnprocessable();
    $this->postJson($path, ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'Cannot send'])->assertNotFound();
    $this->actingAs($outside->refresh(), 'web')->withSession(chatHttpSession($outside));
    $this->getJson($path.'?epoch=1')->assertNotFound();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonCount(0, 'conversations');
    $this->getJson($base.'/direct-conversations?focus='.$conversation)->assertOk()->assertJsonCount(0, 'conversations')->assertJsonPath('focused', null);
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => true])->assertNotFound();
    $this->postJson($readMarker, $target)->assertNotFound();
    DB::table('users')->where('id', $actor->id)->increment('access_revision');
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.requires_readmission', true)->assertJsonPath('conversations.0.refresh_on_open', true)->assertJsonMissingPath('conversations.0.recent');
    $this->postJson($readMarker, $target)->assertConflict();
    $participant = DB::table('chat_conversation_participants')->where('conversation_id', $conversation)->where('id', $created['participant_id']);
    $admitted = $participant->first();
    $participant->update(['left_at' => now()]);
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.refresh_on_open', false);
    $participant->update(['left_at' => null, 'admitted_security_version' => $admitted->admitted_security_version + 1]);
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.refresh_on_open', false);
    $participant->update(['admitted_security_version' => $admitted->admitted_security_version]);
    $this->getJson($path.'?epoch=1')->assertConflict();
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => false])->assertUnprocessable();
    $this->postJson($readmit, ['epoch' => 1, 'confirmed' => true])->assertOk()->assertJsonPath('epoch', 2);
    $this->getJson($path.'?epoch=2')->assertOk()->assertJsonCount(0, 'messages');
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.recent.last_message_at', null)->assertJsonPath('conversations.0.recent.unread_count', 0);
    $this->getJson($path.'?epoch=1')->assertConflict();
    expect(DB::table('chat_conversation_messages')->count())->toBe(2);
    // Loss of configured key makes an otherwise enabled direct runtime unavailable, no plaintext fallback.
    $source->current = null;
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $this->getJson($path.'?epoch=1')->assertNotFound();
    $this->actingAs($manager->refresh(), 'web')->withSession(chatHttpSession($manager));
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.1.deployment_available', false)->assertJsonPath('addons.1.can_activate', true);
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
    $spaceSettings = $this->getJson('/api/v1/settings/modules/chat')->assertOk()->json('spaces_policy');
    if ($team !== null) {
        expect($spaceSettings['team_channels_enabled'])->toBeTrue();
        expect($spaceSettings['private_groups_enabled'])->toBeFalse();
        $spaceSettings['private_groups_enabled'] = true;
        $spaceInput = ['version' => 4, 'policy' => $settings, 'spaces_policy' => $spaceSettings];
        $this->postJson('/api/v1/settings/modules/chat/review', [...$spaceInput, 'spaces_policy' => [...$spaceSettings, 'channel_max_participants' => 201]])->assertUnprocessable();
        $spaceToken = $this->postJson('/api/v1/settings/modules/chat/review', $spaceInput)->assertOk()->assertJsonPath('spaces_policy.private_groups_enabled', true)->json('token');
        $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
        $this->postJson('/api/v1/settings/modules/chat/commit', [...$spaceInput, 'spaces_policy' => [...$spaceSettings, 'max_private_groups' => 1], 'review_token' => $spaceToken])->assertConflict();
        $this->postJson('/api/v1/settings/modules/chat/commit', [...$spaceInput, 'review_token' => $spaceToken])->assertOk()
            ->assertJsonPath('descriptor.policy_version', 5)->assertJsonPath('spaces_policy.private_groups_enabled', true);
    } else {
        expect($spaceSettings)->toBeNull();
        $this->postJson('/api/v1/settings/modules/chat/review', ['version' => 4, 'policy' => $settings, 'spaces_policy' => [
            'channel_max_participants' => 20, 'team_max_channels' => 10, 'max_private_groups' => 5, 'invitation_expiry_days' => 7,
            'team_channels_enabled' => true, 'private_groups_enabled' => true, 'space_message_notifications' => false,
        ]])->assertUnprocessable();
    }
    expect(DB::table('chat_conversation_messages')->count())->toBe(2);
});

it('orders current admitted direct conversations by actual latest visible active message without retrieving bodies in directory', function (): void {
    $source = new class(chatHttpFixtureRing()) implements ChatKeySource
    {
        public function __construct(private readonly ChatKeyRing $ring) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->ring;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    setRuntimeFixture('chat', ['enabled' => true]);
    $team = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic recency team']) : null;
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $actor = User::factory()->create();
    $alpha = User::factory()->create(['name' => 'Alpha peer']);
    $zeta = User::factory()->create(['name' => 'Zeta peer']);
    chatHttpParticipant($actor, $team, true);
    $alphaId = chatHttpParticipant($alpha, $team, false);
    $zetaId = chatHttpParticipant($zeta, $team, false);
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $alphaRoom = $this->postJson($base.'/direct-conversations', ['peer_identity' => $alphaId])->assertCreated()->json('conversation_id');
    $zetaRoom = $this->postJson($base.'/direct-conversations', ['peer_identity' => $zetaId])->assertCreated()->json('conversation_id');
    $send = fn (string $room) => $this->postJson($base.'/direct-conversations/'.$room.'/messages', ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'Synthetic recency message'])->assertCreated()->json('message_id');
    $send($alphaRoom);
    $this->travel(2)->seconds();
    $last = $send($zetaRoom);
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.conversation_id', $zetaRoom)->assertJsonPath('conversations.0.recent.unread_count', 0)->assertJsonMissingPath('conversations.0.recent.body');
    DB::table('chat_conversation_messages')->where('id', $last)->update(['expires_at' => now()->addSecond()]);
    $this->travel(2)->seconds();
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonPath('conversations.0.conversation_id', $alphaRoom)->assertJsonPath('conversations.1.recent.last_message_at', null);
    $this->travelBack();
});

it('summarizes all admitted unread rooms independently of directory pagination and caps only genuine unread', function (): void {
    $source = new class(chatHttpFixtureRing()) implements ChatKeySource
    {
        public function __construct(private readonly ChatKeyRing $ring) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->ring;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    setRuntimeFixture('chat', ['enabled' => true]);
    $mode = app(InstallationProfile::class)->verifyMarker();
    $team = $mode === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic alert scope']) : null;
    $scope = ChatScope::forMode($mode, $team?->id);
    $actor = User::factory()->create();
    $actorId = chatHttpParticipant($actor, $team, false);
    $actor->refresh();
    $snapshot = DB::transaction(function () use ($scope, $actorId): array {
        AccessMutationLock::acquire();

        return app(ChatAdmissionSnapshotReader::class)->currentLocked(new ChatParticipantIdentity($scope, $actorId))->columns();
    });
    $old = now()->subHours(2);
    $messages = [];
    for ($index = 0; $index < 101; $index++) {
        $peer = User::factory()->create();
        $peerId = chatHttpParticipant($peer, $team, false);
        $pair = [$actorId, $peerId];
        sort($pair, $team === null ? SORT_NUMERIC : SORT_STRING);
        $room = (string) Str::uuid7();
        $own = (string) Str::uuid7();
        $author = (string) Str::uuid7();
        $scopeColumns = $team === null
            ? ['created_by_user_id' => $peerId, 'direct_first_user_id' => $pair[0], 'direct_second_user_id' => $pair[1]]
            : ['team_id' => $team->id, 'created_by_membership_id' => $peerId, 'direct_first_membership_id' => $pair[0], 'direct_second_membership_id' => $pair[1]];
        DB::table('chat_conversations')->insert(['id' => $room, 'kind' => 'direct', ...$scopeColumns, 'last_sequence' => 1, 'created_at' => $old, 'updated_at' => $old]);
        foreach ([[$own, $actorId], [$author, $peerId]] as [$participant, $identity]) {
            $participantScope = $team === null ? ['user_id' => $identity] : ['team_id' => $team->id, 'membership_id' => $identity];
            DB::table('chat_conversation_participants')->insert(['id' => $participant, 'conversation_id' => $room, ...$participantScope, ...$snapshot, 'joined_at' => $old, 'created_at' => $old, 'updated_at' => $old]);
        }
        $message = (string) Str::uuid7();
        $at = $old->copy()->addSeconds($index);
        DB::table('chat_conversation_messages')->insert(['id' => $message, 'conversation_id' => $room, 'author_participant_id' => $author, 'author_epoch' => 1, 'client_operation_id' => (string) Str::uuid7(), 'sequence' => 1, 'state' => 'active', 'encrypted_body' => 'synthetic-unread-metadata-only', 'body_key_version' => 'fixture', 'created_at' => $at, 'expires_at' => $at->copy()->addDays(7)]);
        $messages[] = [$room, $message];
    }
    $this->actingAs($actor, 'web')->withSession(chatHttpSession($actor));
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $path = '/api/v1/account/chat-alerts'.($team === null ? '' : '?team='.$team->id);
    $this->getJson($base.'/direct-conversations')->assertOk()->assertJsonCount(25, 'conversations')->assertJsonPath('has_more', true);
    $this->getJson($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('unread_count', 100)->assertJsonCount(100, 'rooms')
        ->assertJsonPath('rooms.0.id', $messages[100][0])->assertJsonMissingPath('rooms.0.body');
    [$room, $message] = $messages[100];
    $this->postJson($base.'/direct-conversations/'.$room.'/read', ['epoch' => 1, 'message_id' => $message, 'sequence' => 1])->assertOk();
    $this->getJson($path)->assertOk()->assertJsonPath('unread_count', 100)->assertJsonPath('rooms.99.id', $messages[0][0]);
    [$room, $message] = $messages[99];
    $this->postJson($base.'/direct-conversations/'.$room.'/read', ['epoch' => 1, 'message_id' => $message, 'sequence' => 1])->assertOk();
    $this->getJson($path)->assertOk()->assertJsonPath('unread_count', 99)->assertJsonCount(99, 'rooms');
    $this->getJson('/api/v1/account/chat-alerts?team='.(string) Str::uuid7())->assertNotFound();
    DB::table('users')->where('id', $actor->id)->increment('access_revision');
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $this->getJson($path)->assertOk()->assertJsonPath('unread_count', 0)->assertJsonCount(0, 'rooms');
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
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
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

it('delivers only exact opted-in current direct recipient notices and never replays a push', function (): void {
    $source = new class(chatHttpFixtureRing()) implements ChatKeySource
    {
        public function __construct(private readonly ChatKeyRing $current) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->current;
        }
    };
    $this->app->instance(ChatKeySource::class, $source);
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $manager = chatHttpManager();
    $this->actingAs($manager, 'web')->withSession(chatHttpSession($manager));
    $review = $this->postJson('/api/v1/modules/addons/chat/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
    $this->postJson('/api/v1/modules/addons/chat/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $review])->assertOk();
    $settings = $this->getJson('/api/v1/settings/modules/chat')->assertOk()->assertJsonPath('policy.push_allowed', false)->json('policy');
    $settings['push_allowed'] = true;
    $policyInput = ['version' => 2, 'policy' => $settings];
    $token = $this->postJson('/api/v1/settings/modules/chat/review', $policyInput)->assertOk()->json('token');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'Synthetic-chat-only-42'])->assertCreated();
    $this->postJson('/api/v1/settings/modules/chat/commit', [...$policyInput, 'review_token' => $token])->assertOk()->assertJsonPath('policy.push_allowed', true);
    $team = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Synthetic notification scope']) : null;
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $actor = User::factory()->create();
    $peer = User::factory()->create();
    $outside = User::factory()->create();
    chatHttpParticipant($actor, $team, true);
    $peerId = chatHttpParticipant($peer, $team, false);
    chatHttpParticipant($outside, $team, false);
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $conversation = $this->postJson($base.'/direct-conversations', ['peer_identity' => $peerId])->assertCreated()->json('conversation_id');
    $path = $base.'/direct-conversations/'.$conversation.'/messages';
    Queue::fake();
    $first = $this->postJson($path, ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'sensitive fixture only'])->assertCreated()->json('message_id');
    $this->assertDatabaseHas('chat_conversation_notice_sources', ['message_id' => $first, 'user_id' => $peer->id, 'push_preference_version' => null]);
    Queue::assertNotPushed(SendAccountNoticePush::class);
    $firstNotice = DB::table('chat_conversation_notice_sources')->where('message_id', $first)->value('notice_id');
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'session.encrypt' => false, 'webpush.enabled' => true, 'webpush.subject' => 'mailto:fixture@example.test', 'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
    app('session')->forgetDrivers();
    $peer->refresh();
    $this->actingAs($peer, 'web')->withSession(chatHttpSession($peer));
    $prefPath = '/api/v1/account/notification-preferences';
    $this->getJson($prefPath)->assertOk()->assertJsonFragment(['key' => 'chat'])->assertJsonFragment(['key' => 'browser_push', 'enabled' => true, 'configurable' => true, 'available' => true]);
    $input = ['account_id' => (string) $peer->id, 'version' => 1, 'changes' => [['category' => 'chat', 'channel' => 'browser_push', 'enabled' => true]]];
    $this->patchJson($prefPath, $input)->assertOk()->assertJsonPath('version', 1);
    $this->assertDatabaseMissing('user_preferences', ['user_id' => $peer->id]);
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonCount(0, 'items')->assertJsonPath('unread_count', 0);
    expect(app(ChatNoticeAccess::class)->destination($peer, $firstNotice))->toBe(['chat_conversation_id' => $conversation, 'chat_team_id' => $team?->id]);
    $this->getJson('/api/v1/account/notifications/foreground')->assertOk()->assertJsonPath('items.0.id', $firstNotice)->assertJsonPath('items.0.chat_conversation_id', $conversation);
    $this->postJson('/api/v1/account/notifications/'.$firstNotice.'/foreground')->assertOk()->assertJsonPath('id', $firstNotice);
    // The Laravel HTTP harness does not retain the browser's session cookie automatically.
    $foreground = app(ForegroundNoticeDelivery::class);
    expect($foreground->claimForeground($peer, session()->getId(), $firstNotice))->toBeNull()
        ->and($foreground->claimNative($firstNotice, $foreground::sessionBinding($peer, session()->getId())))->toBeFalse();
    $this->postJson('/api/v1/account/notifications/'.$firstNotice.'/read')->assertNotFound();
    $this->postJson('/api/v1/account/notifications/read-all')->assertNoContent();
    $this->assertDatabaseHas('account_notices', ['id' => $firstNotice, 'read_at' => null]);
    // Default ON is not device enrollment. Even with valid VAPID configuration,
    // no new push is issued until an eligible browser explicitly enrolls.
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $withoutDevice = $this->postJson($path, ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'no enrolled device fixture'])->assertCreated()->json('message_id');
    $this->assertDatabaseHas('chat_conversation_notice_sources', ['message_id' => $withoutDevice, 'user_id' => $peer->id, 'push_preference_version' => null]);
    Queue::assertNotPushed(SendAccountNoticePush::class);
    $this->actingAs($peer->refresh(), 'web')->withSession(chatHttpSession($peer));
    // A synthetic registered device with a durable session; no provider network is used.
    $sid = Str::random(40);
    DB::table('sessions')->insert(['id' => $sid, 'user_id' => $peer->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $req = Request::create('/synthetic');
    $session = new Store('chat-notice-fixture', new ArraySessionHandler(120), $sid);
    $session->start();
    $session->put('portal.credential_proof', app(PortalSession::class)->credentialFingerprint($peer));
    $req->setLaravelSession($session);
    $subscription = ['endpoint' => 'https://fcm.googleapis.com/fcm/send/fixture-chat', 'keys' => ['p256dh' => $keys['publicKey'], 'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=')]];
    app(PushSubscriptions::class)->register($peer, $req, $subscription);
    $this->travel(1)->seconds();
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $body = ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'next sensitive fixture'];
    $second = $this->postJson($path, $body)->assertCreated()->json('message_id');
    $this->postJson($path, $body)->assertOk()->assertJsonPath('replayed', true);
    $notice = DB::table('chat_conversation_notice_sources')->where('message_id', $second)->firstOrFail();
    expect((int) $notice->push_preference_version)->toBe(1);
    Queue::assertPushed(SendAccountNoticePush::class, 1);
    Queue::assertPushed(SendAccountNoticePush::class, fn ($job): bool => $job->noticeId === $notice->notice_id && $job->delay === 5);
    $this->assertDatabaseCount('chat_conversation_notice_sources', 3);
    $guard = app(ChatNoticeDelivery::class);
    expect($guard->allowed($peer, $notice->notice_id))->toBeTrue()->and($guard->allowed($peer, $firstNotice))->toBeFalse()->and($guard->allowed($outside, $notice->notice_id))->toBeFalse();
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    $push = app(PushSubscriptions::class);
    $push->deliverNotice($notice->notice_id, $delivery);
    $push->deliverNotice($notice->notice_id, $delivery);
    expect($delivery->calls)->toBe(1);
    $foreground = app(ForegroundNoticeDelivery::class);
    expect($foreground->claimForeground($peer, $sid, $notice->notice_id))->toBeNull()
        ->and($foreground->claimForeground($outside, Str::random(40), $notice->notice_id))->toBeNull()
        ->and($foreground->claimForeground($peer, Str::random(40), $notice->notice_id))->not->toBeNull();
    $this->patchJson($path.'/'.$second, ['epoch' => 1, 'version' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'edited fixture'])->assertOk();
    Queue::assertPushed(SendAccountNoticePush::class, 1);
    expect($guard->allowed($peer, $notice->notice_id))->toBeFalse();
    $this->deleteJson($path.'/'.$second, ['epoch' => 1, 'version' => 2, 'operation_id' => (string) Str::uuid7(now())])->assertOk();
    Queue::assertPushed(SendAccountNoticePush::class, 1);
    $this->assertDatabaseCount('chat_conversation_notice_sources', 3);
    $this->actingAs($outside->refresh(), 'web')->withSession(chatHttpSession($outside));
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonCount(0, 'items');
    $this->postJson('/api/v1/account/notifications/'.$notice->notice_id.'/foreground')->assertConflict();
    $this->actingAs($peer->refresh(), 'web')->withSession(chatHttpSession($peer));
    $this->postJson('/api/v1/account/notifications/'.$notice->notice_id.'/foreground')->assertConflict();
    $this->patchJson($prefPath, [...$input, 'changes' => [['category' => 'chat', 'channel' => 'browser_push', 'enabled' => false]]])->assertOk()->assertJsonPath('version', 2);
    $this->assertDatabaseHas('user_preferences', ['user_id' => $peer->id, 'notice_version' => 2, 'chat_push_enabled' => false, 'news_push_enabled' => true]);
    expect($guard->allowed($peer, $notice->notice_id))->toBeFalse();
    // Re-enrollment must not override the saved OFF choice or issue new pushes.
    $push->unregister($peer, $sid);
    $push->register($peer, $req, $subscription);
    $this->getJson($prefPath)->assertOk()->assertJsonFragment(['key' => 'browser_push', 'enabled' => false, 'configurable' => true, 'available' => true]);
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $afterOptOut = $this->postJson($path, ['epoch' => 1, 'operation_id' => (string) Str::uuid7(now()), 'body' => 'opted-out fixture'])->assertCreated()->json('message_id');
    $this->assertDatabaseHas('chat_conversation_notice_sources', ['message_id' => $afterOptOut, 'user_id' => $peer->id, 'push_preference_version' => null]);
    Queue::assertPushed(SendAccountNoticePush::class, 1);
    DB::table('users')->where('id', $peer->id)->increment('access_revision');
    $this->actingAs($peer->refresh(), 'web')->withSession(chatHttpSession($peer));
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonCount(0, 'items')->assertJsonPath('unread_count', 0);
    expect(app(ChatNoticeAccess::class)->destination($peer->refresh(), $firstNotice))->toBeNull();
    $this->travel(91)->days();
    app(ChatRetentionPruner::class)->pruneExpired();
    $this->assertDatabaseCount('chat_conversation_notice_sources', 0);
    $this->assertDatabaseCount('account_notices', 0);
});

it('hides disabled direct chat before directory and history validation in the installed scope', function (): void {
    $this->artisan('chat:register-permissions', ['--confirm' => true])->assertSuccessful();
    $team = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace ? Team::create(['name' => 'Validation scope']) : null;
    $actor = User::factory()->create();
    chatHttpParticipant($actor, $team, true);
    $this->actingAs($actor->refresh(), 'web')->withSession(chatHttpSession($actor));
    $base = $team === null ? '/api/v1/chat' : '/api/v1/workspace/'.$team->id.'/chat';
    $conversation = (string) Str::uuid7();
    $this->getJson($base.'/direct-conversations?page=0&unexpected=1')->assertNotFound();
    $this->getJson($base.'/direct-recipients?focus='.$conversation)->assertNotFound();
    $this->getJson($base.'/direct-conversations/'.$conversation.'/messages?epoch=0')->assertNotFound();
    $this->postJson($base.'/direct-conversations/'.$conversation.'/messages', ['epoch' => '1', 'unexpected' => true])->assertNotFound();
    $this->postJson($base.'/direct-conversations/'.$conversation.'/read', [])->assertNotFound();
    $this->postJson($base.'/direct-conversations/'.$conversation.'/readmit', [])->assertNotFound();
    if ($team !== null) {
        $this->getJson($base.'/spaces/'.$conversation.'/messages?kind=invalid&epoch=0')->assertNotFound();
        $this->postJson($base.'/spaces/'.$conversation.'/messages', ['kind' => 'invalid'])->assertNotFound();
        $this->postJson($base.'/spaces/'.$conversation.'/read', [])->assertNotFound();
    }
});
