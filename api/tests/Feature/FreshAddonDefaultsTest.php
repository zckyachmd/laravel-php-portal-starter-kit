<?php

use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Modules\Addons\AddonRuntimeRegistry;
use App\Services\Modules\Addons\FreshAddonDefaults;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use App\Settings\ChatSettings;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;

uses(RefreshDatabase::class);

it('initializes default ON independently on an empty first install without granting any permission or bypassing Chat key readiness', function (): void {
    config(['webpush.enabled' => false]);
    $source = new class implements ChatKeySource
    {
        public ?ChatKeyRing $key = null;

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    };
    app()->instance(ChatKeySource::class, $source);
    $direct = DB::table('model_has_permissions')->count();
    $roles = DB::table('role_has_permissions')->count();
    $this->artisan('addons:initialize-fresh-defaults')->assertFailed();
    expect(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
    $this->artisan('addons:initialize-fresh-defaults', ['--confirm' => true])->assertFailed();
    expect(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeTrue()
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeTrue()
        ->and(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse();
    $source->key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture-v1', ['fixture-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
    $this->artisan('addons:initialize-fresh-defaults', ['--confirm' => true])->assertSuccessful();
    expect(app(AddonPolicy::class)->current(AddonKey::Chat))->toMatchArray(['enabled' => true, 'deployment_available' => true, 'policy_version' => 1]);
    expect(app(AddonPolicy::class)->current(AddonKey::News))->toMatchArray(['enabled' => true, 'policy_version' => 1]);
    $this->artisan('addons:initialize-fresh-defaults', ['--confirm' => true])->assertSuccessful();
    expect(DB::table('model_has_permissions')->count())->toBe($direct)->and(DB::table('role_has_permissions')->count())->toBe($roles);
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->push_allowed)->toBeTrue();
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->oversight_enabled)->toBeFalse();
    expect(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->push_enabled)->toBeFalse();
    expect(DB::table('activity_log')->where('log_name', 'settings_runtime')->whereIn('revision_domain', ['announcements', 'chat'])->count())->toBe(0);
});

it('does not change choices or register definitions on populated or upgraded installations', function (): void {
    User::factory()->create();
    $this->artisan('addons:initialize-fresh-defaults', ['--confirm' => true])->assertFailed();
    expect(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse()->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
});

it('preserves existing migration histories even when no accounts exist', function (): void {
    DB::table('migrations')->where('migration', '2027_01_01_000042_create_chat_conversations_table')->update(['batch' => 2]);
    $this->artisan('addons:initialize-fresh-defaults', ['--confirm' => true])->assertFailed();
    expect(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse()->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
});

it('registers ready explicit OFF definitions without authority and preserves OFF on retries before the first account', function (): void {
    $defaults = app(FreshAddonDefaults::class);
    $roles = DB::table('role_has_permissions')->count();
    $direct = DB::table('model_has_permissions')->count();
    expect($defaults->initialize(AddonKey::News, false))->toBe('disabled')
        ->and($defaults->initialize(AddonKey::News, true))->toBe('already_initialized')
        ->and(app(AddonPolicy::class)->current(AddonKey::News))->toMatchArray(['enabled' => false, 'policy_version' => 1, 'deployment_available' => true])
        ->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeTrue()
        ->and(DB::table('role_has_permissions')->count())->toBe($roles)
        ->and(DB::table('model_has_permissions')->count())->toBe($direct);
    setForceMfaFixture(false);
    $viewer = User::factory()->create();
    $viewer->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'modules.view']);
    $this->actingAs($viewer, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)]);
    $list = $this->getJson('/api/v1/modules/addons')->assertOk()->json('addons');
    expect(collect($list)->firstWhere('key', 'announcements'))->toMatchArray(['state' => 'disabled', 'policy_version' => 1, 'deployment_available' => true, 'can_activate' => false, 'settings_route_key' => null]);
    $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertForbidden();
    $operator = User::factory()->create();
    $operator->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'modules.view', 'settings.announcements.view', 'settings.announcements.activate']);
    $this->actingAs($operator, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($operator)]);
    $list = $this->getJson('/api/v1/modules/addons')->assertOk()->json('addons');
    expect(collect($list)->firstWhere('key', 'announcements'))->toMatchArray(['state' => 'disabled', 'can_activate' => true]);
    $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk();
    expect(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse();
});

it('lists known unregistered adapters as unavailable without granting authority', function (): void {
    setForceMfaFixture(false);
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'modules.view']);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $list = $this->getJson('/api/v1/modules/addons')->assertOk()->json('addons');
    foreach (['announcements', 'chat'] as $key) {
        expect(collect($list)->firstWhere('key', $key))->toMatchArray(['state' => 'unavailable', 'policy_version' => null, 'deployment_available' => false, 'can_activate' => false, 'can_view_settings' => false, 'settings_route_key' => null]);
    }
});

it('never invents absent adapters', function (): void {
    app()->instance(AddonRuntimeRegistry::class, new AddonRuntimeRegistry);
    setForceMfaFixture(false);
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'modules.view']);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonCount(0, 'addons');
});

it('does not modify partially registered or conflicting definitions during fresh setup', function (): void {
    DB::table('permissions')->insert(['name' => 'settings.announcements.view', 'guard_name' => 'api', 'created_at' => now(), 'updated_at' => now()]);
    expect(app(FreshAddonDefaults::class)->initialize(AddonKey::News, false))->toBe('unavailable')
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
    $this->assertDatabaseHas('permissions', ['name' => 'settings.announcements.view', 'guard_name' => 'api']);
    $this->assertDatabaseMissing('permissions', ['name' => 'settings.announcements.view', 'guard_name' => 'web']);
});

it('never initializes Chat browser policy on an upgraded empty schema', function (): void {
    DB::table('migrations')->where('migration', '2027_01_01_000019_create_installation_identity_table')->update(['batch' => 2]);
    $this->artisan('addons:initialize-fresh-defaults', ['--confirm' => true])->assertFailed();
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->push_allowed)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse();
});

it('defaults fresh enabled Announcements browser delivery ON only with configured transport and never overrides initialized choices', function (): void {
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'webpush.enabled' => true, 'webpush.subject' => 'mailto:fixture@example.test',
        'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
    $defaults = app(FreshAddonDefaults::class);
    expect($defaults->initialize(AddonKey::News, true))->toBe('enabled')
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->push_enabled)->toBeTrue()
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->email_enabled)->toBeFalse();
    setRuntimeFixture('announcements', ['push_enabled' => false]);
    expect($defaults->initialize(AddonKey::News, true))->toBe('already_initialized')
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->push_enabled)->toBeFalse();
});

it('preserves the initial Announcements transport OFF choice when the module was disabled', function (): void {
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'webpush.enabled' => true, 'webpush.subject' => 'mailto:fixture@example.test',
        'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
    $defaults = app(FreshAddonDefaults::class);
    expect($defaults->initialize(AddonKey::News, false))->toBe('disabled')
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->push_enabled)->toBeFalse()
        ->and($defaults->initialize(AddonKey::News, true))->toBe('already_initialized')
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse()
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->push_enabled)->toBeFalse()
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->email_enabled)->toBeFalse();
});

it('keeps the fresh browser delivery defaults scoped to each enabled add-on', function (): void {
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'webpush.enabled' => true, 'webpush.subject' => 'mailto:fixture@example.test',
        'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
    $key = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture-v1', ['fixture-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
    app()->instance(ChatKeySource::class, new class($key) implements ChatKeySource
    {
        public function __construct(private readonly ChatKeyRing $key) {}

        public function ring(): ?ChatKeyRing
        {
            return $this->key;
        }
    });
    $defaults = app(FreshAddonDefaults::class);
    $settings = app(RuntimeSettings::class);
    $roles = DB::table('role_has_permissions')->count();
    $direct = DB::table('model_has_permissions')->count();
    expect($defaults->initialize(AddonKey::News, true))->toBe('enabled')
        ->and($settings->read(AnnouncementSettings::class)->push_enabled)->toBeTrue()
        ->and($settings->read(AnnouncementSettings::class)->email_enabled)->toBeFalse()
        ->and($settings->read(ChatSettings::class)->push_allowed)->toBeFalse()
        ->and($defaults->initialize(AddonKey::Chat, true))->toBe('enabled')
        ->and($settings->read(ChatSettings::class)->push_allowed)->toBeTrue()
        ->and($settings->read(ChatSettings::class)->oversight_enabled)->toBeFalse()
        ->and($settings->read(AnnouncementSettings::class)->push_enabled)->toBeTrue()
        ->and(DB::table('role_has_permissions')->count())->toBe($roles)
        ->and(DB::table('model_has_permissions')->count())->toBe($direct);
});
