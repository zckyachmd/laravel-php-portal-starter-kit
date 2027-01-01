<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use App\Settings\ChatSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Encryption\Encrypter;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

beforeEach(function (): void {
    config(['bootstrap.admin' => ['name' => 'Fresh lineage fixture', 'username' => 'fixture-admin', 'email' => 'fixture-admin@example.test'],
        'bootstrap.addons' => ['chat' => true, 'announcements' => true], 'bootstrap.team' => ['name' => null, 'description' => null],
        'webpush.enabled' => false]);
    Env::getRepository()->set('PORTAL_BOOTSTRAP_PASSWORD', 'Abcd!123');
    app()->instance(ChatKeySource::class, new class implements ChatKeySource
    {
        public function ring(): ?ChatKeyRing
        {
            return ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'fixture', ['fixture' => base64_encode(Encrypter::generateKey('aes-256-gcm'))]);
        }
    });
});

afterEach(function (): void {
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
});

it('uses native migrate and seed for canonical schema and required defaults only, then explicitly bootstraps once', function (): void {
    $this->artisan('migrate')->assertSuccessful();
    expect(DB::table('migrations')->count())->toBe(65)
        ->and(count(Schema::getTables()))->toBe(ProductProfile::teamsMode() === TeamsMode::TeamWorkspace ? 66 : 56)
        ->and(DB::table('installation_identity')->count())->toBe(0)
        ->and(DB::table('settings')->count())->toBe(0)
        ->and(DB::table('users')->count())->toBe(0);
    $this->artisan('app:check')->assertFailed();
    $this->artisan('db:seed')->assertSuccessful();
    expect(DB::table('installation_identity')->sole()->schema_contract)->toEqual(5)
        ->and(DB::table('settings')->count())->toBe(75)
        ->and(DB::table('settings_revisions')->count())->toBe(7)
        ->and(DB::table('users')->count())->toBe(0)
        ->and(DB::table('roles')->count())->toBe(0)
        ->and(DB::table('role_has_permissions')->count())->toBe(0)
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeFalse()
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeFalse();
    $identity = (array) DB::table('installation_identity')->sole();
    expect(Str::isUuid($identity['installation_id'], 7))->toBeTrue()
        ->and($identity['identity_fingerprint'])->toBe(ProductProfile::fingerprint(ProductProfile::current()));
    $settings = DB::table('settings')->orderBy('id')->get()->toJson();
    $definitions = DB::table('permissions')->orderBy('id')->get()->toJson();
    $this->artisan('db:seed')->assertSuccessful();
    expect(DB::table('settings')->orderBy('id')->get()->toJson())->toBe($settings)
        ->and(DB::table('permissions')->orderBy('id')->get()->toJson())->toBe($definitions)
        ->and((array) DB::table('installation_identity')->sole())->toBe($identity);
    $this->artisan('app:check')->assertFailed();
    $this->artisan('app:install')->assertSuccessful();
    $user = User::sole();
    $permissions = $user->getAllPermissions()->pluck('name')->sort()->values()->all();
    expect(Hash::check('Abcd!123', $user->password))->toBeTrue()
        ->and($user->password_change_required)->toBeFalse()
        ->and(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeTrue()
        ->and(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->enabled)->toBeTrue();
    foreach ([AddonKey::Chat, AddonKey::News] as $key) {
        expect(array_diff(array_keys(RuntimePermissionCatalog::addonGlobal($key)), $permissions))->toBe([]);
    }
    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        expect(DB::table('teams')->count())->toBe(0)->and(DB::table('team_memberships')->count())->toBe(0);
        expect(Schema::hasColumn('chat_spaces', 'visibility'))->toBeTrue();
    }
    $ledger = DB::table('migrations')->orderBy('migration')->get()->toJson();
    $settings = DB::table('settings')->orderBy('id')->get()->toJson();
    config(['bootstrap.addons' => ['chat' => false, 'announcements' => false], 'bootstrap.admin.email' => 'changed@example.test']);
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
    $this->artisan('migrate')->assertSuccessful();
    $this->artisan('db:seed')->assertSuccessful();
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    $this->artisan('catalog:sync --check')->assertSuccessful();
    expect(DB::table('migrations')->orderBy('migration')->get()->toJson())->toBe($ledger)
        ->and(DB::table('settings')->orderBy('id')->get()->toJson())->toBe($settings)
        ->and((array) DB::table('installation_identity')->sole())->toBe($identity)
        ->and(User::sole()->id)->toBe($user->id)
        ->and(User::sole()->getAllPermissions()->pluck('name')->sort()->values()->all())->toBe($permissions);
});

it('does not seed or bootstrap over partial records or modified required defaults', function (): void {
    $this->artisan('migrate')->assertSuccessful();
    DB::table('cache')->insert(['key' => 'synthetic-existing', 'value' => 'fixture', 'expiration' => 1]);
    expect(fn () => $this->artisan('db:seed')->run())->toThrow(RuntimeException::class, 'Fresh initialization requires empty application tables.');
    expect(DB::table('settings')->count())->toBe(0)->and(DB::table('users')->count())->toBe(0)
        ->and(DB::table('cache')->count())->toBe(1);
    $this->artisan('app:install')->assertFailed();
    DB::table('cache')->where('key', 'synthetic-existing')->delete();
    $this->artisan('db:seed')->assertSuccessful();
    DB::table('settings')->where('group', 'application')->where('name', 'name')->update(['payload' => json_encode('Preserved fixture')]);
    $before = DB::table('settings')->orderBy('id')->get()->toJson();
    $this->artisan('app:install')->assertFailed();
    expect(DB::table('settings')->orderBy('id')->get()->toJson())->toBe($before)
        ->and(DB::table('users')->count())->toBe(0);
});

it('refuses a legacy ledger before native migration DDL or seeding', function (): void {
    $this->artisan('migrate:install')->assertSuccessful();
    DB::table('migrations')->insert(['migration' => '0001_01_01_000001_create_identity_tables', 'batch' => 1]);
    Schema::create('legacy_fixture', fn ($table) => $table->id());
    DB::table('legacy_fixture')->insert(['id' => 1]);
    $tables = Schema::getTables();
    $ledger = DB::table('migrations')->get()->toJson();
    expect(fn () => $this->artisan('migrate')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    expect(fn () => $this->artisan('db:seed')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    $this->artisan('app:install --deploy')->assertFailed();
    $this->artisan('catalog:sync --check')->assertFailed();
    expect(Schema::getTables())->toBe($tables)
        ->and(DB::table('migrations')->get()->toJson())->toBe($ledger)
        ->and(DB::table('legacy_fixture')->count())->toBe(1);
});

it('refuses the previous canonical conversation table ledger before changing an installed database', function (): void {
    $this->artisan('migrate')->assertSuccessful();
    $this->artisan('db:seed')->assertSuccessful();
    $previous = [
        'chat_conversation_participants' => 'chat_participants',
        'chat_conversation_messages' => 'chat_messages',
        'chat_conversation_message_operations' => 'chat_message_operations',
        'chat_conversation_notice_sources' => 'chat_notice_sources',
    ];
    foreach ($previous as $current => $old) {
        $migration = DB::table('migrations')->where('migration', 'like', '%_create_'.$current.'_table')->sole()->migration;
        DB::table('migrations')->where('migration', $migration)->update(['migration' => str_replace($current, $old, $migration)]);
    }
    $tables = Schema::getTables();
    $ledger = DB::table('migrations')->get()->toJson();
    $settings = DB::table('settings')->get()->toJson();
    expect(fn () => $this->artisan('migrate')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    expect(fn () => $this->artisan('db:seed')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    $this->artisan('app:install --deploy')->assertFailed();
    expect(Schema::getTables())->toBe($tables)
        ->and(DB::table('migrations')->get()->toJson())->toBe($ledger)
        ->and(DB::table('settings')->get()->toJson())->toBe($settings);
});

it('refuses a retired conversation mentions ledger and an obsolete table before writes', function (): void {
    $this->artisan('migrate')->assertSuccessful();
    $this->artisan('db:seed')->assertSuccessful();
    Schema::create('chat_conversation_mentions', fn ($table) => $table->id());
    DB::table('chat_conversation_mentions')->insert(['id' => 1]);
    $retired = '2027_01_01_000046_create_chat_conversation_mentions_table';
    DB::table('migrations')->insert(['migration' => $retired, 'batch' => 1]);
    $tables = Schema::getTables();
    $ledger = DB::table('migrations')->get()->toJson();
    $settings = DB::table('settings')->get()->toJson();
    expect(fn () => $this->artisan('migrate')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    expect(fn () => $this->artisan('db:seed')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    $this->artisan('app:install --deploy')->assertFailed();
    expect(Schema::getTables())->toBe($tables)
        ->and(DB::table('migrations')->get()->toJson())->toBe($ledger)
        ->and(DB::table('settings')->get()->toJson())->toBe($settings)
        ->and(DB::table('chat_conversation_mentions')->count())->toBe(1);

    // Even an otherwise canonical ledger cannot make this obsolete table acceptable.
    DB::table('migrations')->where('migration', $retired)->delete();
    $ledger = DB::table('migrations')->get()->toJson();
    expect(fn () => $this->artisan('migrate')->run())->toThrow(RuntimeException::class, 'Obsolete Chat mentions table.');
    expect(fn () => $this->artisan('db:seed')->run())->toThrow(RuntimeException::class, 'Obsolete Chat mentions table.');
    $this->artisan('app:install --deploy')->assertFailed();
    expect(Schema::getTables())->toBe($tables)
        ->and(DB::table('migrations')->get()->toJson())->toBe($ledger)
        ->and(DB::table('settings')->get()->toJson())->toBe($settings)
        ->and(DB::table('chat_conversation_mentions')->count())->toBe(1);
});

it('rejects the previous standalone navigation and singular settings revision migration ledger without writes', function (): void {
    $this->artisan('migrate')->assertSuccessful();
    $migration = DB::table('migrations')->where('migration', 'like', '%_create_settings_revisions_table')->sole()->migration;
    DB::table('migrations')->where('migration', $migration)->update(['migration' => str_replace('settings_revisions', 'setting_revisions', $migration)]);
    DB::table('migrations')->insert(['migration' => '2027_01_01_000029_create_navigation_settings_table', 'batch' => 1]);
    $before = [Schema::getTables(), DB::table('migrations')->get()->toJson(), DB::table('settings')->get()->toJson()];
    expect(fn () => $this->artisan('migrate')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    expect(fn () => $this->artisan('db:seed')->run())->toThrow(RuntimeException::class, 'The migration ledger is not canonical.');
    $this->artisan('app:install --deploy')->assertFailed();
    expect([Schema::getTables(), DB::table('migrations')->get()->toJson(), DB::table('settings')->get()->toJson()])->toBe($before);
});

it('uses native reverse-order rollback only in a disposable canonical test database', function (): void {
    expect(app()->environment('testing'))->toBeTrue()->and(DB::getDatabaseName())->toBe(':memory:');
    $this->artisan('migrate')->assertSuccessful();
    expect(DB::table('migrations')->count())->toBe(65);
    $this->artisan('migrate:rollback')->assertSuccessful();
    expect(collect(Schema::getTables())->pluck('name')->all())->toBe(['migrations'])
        ->and(DB::table('migrations')->count())->toBe(0);
});

it('refuses an established database with missing identity before pending schema changes', function (): void {
    $this->artisan('migrate')->assertSuccessful();
    DB::table('settings_revisions')->insert(['domain' => 'navigation', 'version' => 1, 'recovery_epoch' => 1, 'invitation_epoch' => 1, 'updated_at' => now()]);
    $before = [Schema::getTables(), DB::table('migrations')->get()->toJson(), DB::table('settings_revisions')->get()->toJson()];
    expect(fn () => $this->artisan('migrate')->run())->toThrow(RuntimeException::class, 'Fresh initialization requires empty application tables.');
    expect(fn () => $this->artisan('db:seed')->run())->toThrow(RuntimeException::class, 'Fresh initialization requires empty application tables.');
    $this->artisan('app:install --deploy')->assertFailed();
    expect([Schema::getTables(), DB::table('migrations')->get()->toJson(), DB::table('settings_revisions')->get()->toJson()])->toBe($before)
        ->and(DB::table('installation_identity')->count())->toBe(0);
});
