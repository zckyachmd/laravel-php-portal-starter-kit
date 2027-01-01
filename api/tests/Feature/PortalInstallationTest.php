<?php

use App\Actions\Fortify\CreateNewUser;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\PermissionCatalog;
use App\Services\Access\ProtectedAddonAdministratorPermissions;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Auth\PasswordLifecycle;
use App\Services\Auth\PasswordRules;
use App\Services\Chat\ChatNotificationPreferences;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Settings\AuthenticationSettings;
use App\Services\Settings\PasswordPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use App\Settings\ChatSettings;
use Illuminate\Encryption\Encrypter;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

beforeEach(function (): void {
    config(['bootstrap.admin' => [
        'name' => 'First Administrator',
        'username' => 'first-admin',
        'email' => 'admin@example.org',
    ]]);
    Env::getRepository()->set('PORTAL_BOOTSTRAP_PASSWORD', 'Initial!Password12345');
});

afterEach(function (): void {
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
});

it('keeps the installer password outside Laravel configuration', function (): void {
    expect(config('bootstrap.admin'))->toHaveKeys(['name', 'username', 'email'])
        ->and(config('bootstrap.admin'))->not->toHaveKey('password')
        ->and(config('bootstrap_admin'))->toBeNull();
});

it('creates one verified protected administrator and ignores changed credentials on restart', function (): void {
    config(['bootstrap.addons' => ['chat' => false, 'announcements' => false]]);
    $this->artisan('app:install')->assertSuccessful();
    $user = User::sole();
    expect($user->hasVerifiedEmail())->toBeTrue()
        ->and($user->password_change_required)->toBeFalse()
        ->and(Hash::check('Initial!Password12345', $user->password))->toBeTrue()
        ->and(AppAdminInvariant::before()['protected'])->toBe(1)
        ->and(DB::table('activity_log')->where('log_name', 'role')->where('actor_kind', 'system')->where('properties->actor_origin', 'installer')->count())->toBe(1);
    config(['bootstrap.admin.email' => 'other@example.org']);
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    expect(User::sole()->password)->toBe($user->password)
        ->and(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(1);
});

it('seeds explicit MFA deployment override once without granting unrelated accounts access', function (): void {
    config(['portal.mfa_required' => true]);
    $this->artisan('app:install')->assertSuccessful();
    expect(app(AuthenticationSettings::class)->current())->toBe(['force_mfa' => true, 'version' => 1]);
    expect(Schema::hasTable('portal_authentication_settings_legacy'))->toBeFalse();
    $user = User::factory()->create();
    expect($user->getAllPermissions()->isEmpty())->toBeTrue();
    config(['portal.mfa_required' => false]);
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    expect(app(AuthenticationSettings::class)->current())->toBe(['force_mfa' => true, 'version' => 1])
        ->and($user->refresh()->getAllPermissions()->isEmpty())->toBeTrue()
        ->and(User::count())->toBe(2);
});

it('refuses missing credentials and rolls back a failed installation before retry', function (): void {
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
    $this->artisan('app:install')->assertFailed();
    expect(Schema::hasTable('users'))->toBeFalse();
    Env::getRepository()->set('PORTAL_BOOTSTRAP_PASSWORD', 'Initial!Password12345');
    config(['bootstrap.admin.username' => 'invalid username']);
    $this->artisan('app:install')->assertFailed();
    expect(Schema::hasTable('users'))->toBeFalse();
    config(['bootstrap.admin.username' => 'first-admin']);
    $this->artisan('app:install')->assertSuccessful();
});

it('does not grant access on an existing installation', function (): void {
    $this->artisan('migrate', ['--seed' => true])->assertSuccessful();
    User::factory()->create();
    $this->artisan('app:install --deploy')->assertFailed();
    expect(User::count())->toBe(1)->and(AppAdminInvariant::before()['protected'])->toBe(0);
});

it('does not install during a readiness check', function (): void {
    $this->artisan('app:check')->assertFailed();
    expect(Schema::hasTable('migrations'))->toBeFalse();
});

it('requires explicit deployment for a new migration and rejects a legacy migration ledger', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    $roleEvents = DB::table('activity_log')->where('log_name', 'role')->count();
    $path = sys_get_temp_dir().'/portal-canonical-migration-'.Str::uuid7();
    mkdir($path, 0700);
    mkdir($path.'/migrations', 0700);
    $original = app()->databasePath();
    foreach (glob($original.'/migrations/*.php') as $migration) {
        symlink($migration, $path.'/migrations/'.basename($migration));
    }
    $name = '2099_01_01_000001_create_canonical_test_marker';
    $file = $path.'/migrations/'.$name.'.php';
    file_put_contents($file, '<?php return new class extends \\Illuminate\\Database\\Migrations\\Migration { public function up(): void { \\Illuminate\\Support\\Facades\\Schema::create("canonical_test_marker", fn ($table) => $table->id()); } };');
    app()->useDatabasePath($path);
    try {
        $this->artisan('app:install')->assertFailed();
        $this->artisan('app:check')->assertFailed();
        expect(DB::table('migrations')->where('migration', $name)->exists())->toBeFalse();
        $this->artisan('app:install --deploy')->assertSuccessful();
        expect(DB::table('migrations')->where('migration', $name)->exists())->toBeTrue()
            ->and(User::count())->toBe(1)
            ->and(DB::table('activity_log')->where('log_name', 'role')->count())->toBe($roleEvents);
        DB::table('migrations')->insert(['migration' => 'historical_pre_canonical', 'batch' => 1]);
        $this->artisan('app:install --deploy')->assertFailed();
        expect(User::count())->toBe(1);
    } finally {
        app()->useDatabasePath($original);
        foreach (glob($path.'/migrations/*.php') as $migration) {
            unlink($migration);
        }
        rmdir($path.'/migrations');
        rmdir($path);
    }
});

it('refuses to initialize a database with unknown tables', function (): void {
    Schema::create('external_data', fn ($table) => $table->id());
    $this->artisan('app:install --deploy')->assertFailed();
    expect(Schema::hasTable('migrations'))->toBeFalse();
});

it('accepts the eight character configured default for fresh bootstrap without forcing password change', function (): void {
    Env::getRepository()->set('PORTAL_BOOTSTRAP_PASSWORD', 'Abcd!123');
    $this->artisan('app:install')->assertSuccessful();
    $user = User::sole();
    expect(Hash::check('Abcd!123', $user->password))->toBeTrue()
        ->and($user->password_change_required)->toBeFalse()
        ->and($user->password_changed_at)->not->toBeNull()
        ->and(app(PasswordLifecycle::class)->reason($user))->toBeNull()
        ->and(app(PasswordPolicy::class)->presentation()['password_min_length'])->toBe(8);
    $input = ['name' => 'Other User', 'username' => 'other-user', 'email' => 'other@example.org', 'password' => 'Abcd!123', 'password_confirmation' => 'Abcd!123'];
    expect(Validator::make($input, ['password' => PasswordRules::newPassword()])->passes())->toBeTrue();
    expect(fn () => DB::transaction(fn () => app(CreateNewUser::class)->createBootstrapAdministrator($input)))->toThrow(LogicException::class);
    expect(User::count())->toBe(1);
});

it('rejects less than eight characters before installing any schema', function (): void {
    Env::getRepository()->set('PORTAL_BOOTSTRAP_PASSWORD', 'Abcd!12');
    $this->artisan('app:install')->assertFailed();
    expect(Schema::hasTable('migrations'))->toBeFalse();
});

it('uses shared configured password criteria and preserves existing stricter policy on restart', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    setRuntimeFixture('authentication', ['password_require_uppercase' => true, 'password_require_lowercase' => true, 'password_require_digit' => true, 'password_require_symbol' => true]);
    $rule = app(PasswordPolicy::class)->rule();
    expect(Validator::make(['password' => 'Abcd!123'], ['password' => $rule])->passes())->toBeTrue()
        ->and(Validator::make(['password' => 'abcdefgh'], ['password' => $rule])->fails())->toBeTrue()
        ->and(Validator::make(['password' => str_repeat('Abcd!123', 10)], ['password' => $rule])->fails())->toBeTrue();
    setRuntimeFixture('authentication', ['password_min_length' => 16]);
    $user = User::sole();
    $user->forceFill(['password_change_required' => true])->save();
    $this->artisan('app:install')->assertSuccessful();
    expect(app(PasswordPolicy::class)->presentation()['password_min_length'])->toBe(16)
        ->and(Validator::make(['password' => 'Abcd!123'], ['password' => app(PasswordPolicy::class)->rule()])->fails())->toBeTrue()
        ->and($user->fresh()->password_change_required)->toBeTrue();
});

it('defaults both add-ons on only when their deployment prerequisites are ready', function (): void {
    app()->instance(ChatKeySource::class, new class implements ChatKeySource
    {
        public function ring(): ?ChatKeyRing
        {
            return null;
        }
    });
    expect(config('bootstrap.addons'))->toMatchArray(['chat' => true, 'announcements' => true]);
    $this->artisan('app:install')->expectsOutputToContain('chat is unavailable and remains disabled.')->assertSuccessful();
    expect(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeTrue()
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeFalse()
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->push_allowed)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeTrue()
        ->and(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse()
        ->and(User::sole()->getAllPermissions()->pluck('name')->sort()->values()->all())->toBe(
            collect(array_keys(PermissionCatalog::availableGlobal() + RuntimePermissionCatalog::addonGlobal(AddonKey::News)))->sort()->values()->all()
        );
});

it('honors independently requested initial add-on choices', function (): void {
    config(['bootstrap.addons' => ['chat' => true, 'announcements' => false]]);
    app()->instance(ChatKeySource::class, new class implements ChatKeySource
    {
        public function ring(): ?ChatKeyRing
        {
            return ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture-v1', ['fixture-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
        }
    });
    $this->artisan('app:install')->assertSuccessful();
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeTrue()
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->push_allowed)->toBeTrue()
        ->and(app(ChatNotificationPreferences::class)->snapshot(User::query()->sole()))->toBe(['version' => 1, 'enabled' => true])
        ->and(DB::table('push_subscriptions')->count())->toBe(0)
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeTrue()
        ->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeTrue()
        ->and(User::sole()->getAllPermissions()->pluck('name')->sort()->values()->all())->toBe(
            collect(array_keys(PermissionCatalog::availableGlobal() + RuntimePermissionCatalog::addonGlobal(AddonKey::Chat)))->sort()->values()->all()
        );
    // A reviewed administrator choice to disable push is not reset by install or readiness.
    setRuntimeFixture('chat', ['push_allowed' => false]);
    $this->artisan('app:install --deploy')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->push_allowed)->toBeFalse();
});

it('leaves explicitly disabled add-ons unchanged when bootstrap choices later change', function (): void {
    config(['bootstrap.addons' => ['chat' => false, 'announcements' => false]]);
    app()->instance(ChatKeySource::class, new class implements ChatKeySource
    {
        public function ring(): ?ChatKeyRing
        {
            return ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture-v1', ['fixture-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
        }
    });
    $this->artisan('app:install')->assertSuccessful();
    $addonIds = DB::table('permissions')->whereIn('name', [...app(AddonPermissions::class)->application(AddonKey::News), ...app(AddonPermissions::class)->application(AddonKey::Chat)])->select('id');
    expect(DB::table('role_has_permissions')->whereIn('permission_id', clone $addonIds)->count())->toBe(0)
        ->and(DB::table('model_has_permissions')->whereIn('permission_id', clone $addonIds)->count())->toBe(0);
    $grants = DB::table('role_has_permissions')->count();
    config(['bootstrap.addons' => ['chat' => true, 'announcements' => true]]);
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:install --deploy')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    expect(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeFalse()
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->push_allowed)->toBeFalse()
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse()
        ->and(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeTrue()
        ->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeTrue()
        ->and(DB::table('role_has_permissions')->count())->toBe($grants);
});

it('grants exact application permissions for both fresh enabled addons without granting team access and preserves reviewed changes on restart', function (): void {
    config(['bootstrap.addons' => ['chat' => true, 'announcements' => true]]);
    app()->instance(ChatKeySource::class, new class implements ChatKeySource
    {
        public function ring(): ?ChatKeyRing
        {
            return ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture-v1', ['fixture-v1' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
        }
    });
    $this->artisan('app:install')->assertSuccessful();
    $user = User::sole();
    $expected = array_keys(PermissionCatalog::availableGlobal() + RuntimePermissionCatalog::addonGlobal(AddonKey::Chat) + RuntimePermissionCatalog::addonGlobal(AddonKey::News));
    sort($expected);
    expect($user->getAllPermissions()->pluck('name')->sort()->values()->all())->toBe($expected)
        ->and(DB::table('model_has_permissions')->count())->toBe(0)
        ->and(DB::table('activity_log')->where('log_name', 'role')->where('event', 'system_role_addon_permissions_updated')->where('properties->actor_origin', 'installer')->count())->toBe(2);
    if (Schema::hasTable('team_memberships')) {
        expect(DB::table('teams')->count())->toBe(0)
            ->and(DB::table('team_memberships')->count())->toBe(0)
            ->and(DB::table('team_role_assignments')->count())->toBe(0);
    }
    $definition = DB::table('roles')->whereNotNull('name_key')->where('system_kind', 'super_admin')->sole();
    // An actual reviewed revocation of a leaf permission must survive install and deploy.
    app(ProtectedAddonAdministratorPermissions::class)->apply(AddonKey::News, (string) $definition->id, (string) $user->getKey(), (string) $definition->version, 'revoke', ['announcements.delivery.view']);
    config(['bootstrap.addons' => ['chat' => false, 'announcements' => false]]);
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:install --deploy')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    expect($user->refresh()->getAllPermissions()->pluck('name')->sort()->values()->all())->toBe(array_values(array_diff($expected, ['announcements.delivery.view'])))
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeTrue()
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeTrue();
});

it('rejects malformed initial add-on choices before installing any schema', function (): void {
    config(['bootstrap.addons.chat' => 'invalid']);
    $this->artisan('app:install')->assertFailed();
    expect(Schema::hasTable('migrations'))->toBeFalse();
});

it('provides complete read-only application readiness without creating or repairing an installation', function (): void {
    $this->artisan('app:check')->assertFailed();
    expect(Schema::getTables())->toBe([]);
    $this->artisan('app:install')->assertSuccessful();
    $snapshot = fn (): array => [
        DB::table('migrations')->orderBy('id')->get()->toJson(),
        DB::table('installation_identity')->get()->toJson(),
        DB::table('settings')->orderBy('id')->get()->toJson(),
        DB::table('settings_revisions')->orderBy('domain')->get()->toJson(),
        DB::table('users')->orderBy('id')->get()->toJson(),
        DB::table('permissions')->orderBy('id')->get()->toJson(),
        DB::table('role_has_permissions')->orderBy('permission_id')->get()->toJson(),
        DB::table('activity_log')->orderBy('id')->get()->toJson(),
    ];
    $before = $snapshot();
    $this->artisan('app:check')->assertSuccessful();
    expect($snapshot())->toBe($before);
    DB::table('permissions')->where('name', 'users.export')->where('guard_name', 'web')->delete();
    $before = $snapshot();
    $this->artisan('app:check')->assertFailed();
    expect($snapshot())->toBe($before);
});
