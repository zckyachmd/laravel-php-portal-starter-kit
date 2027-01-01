<?php

use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Auth\PortalSession;
use App\Services\Modules\NavigationSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;

beforeEach(function (): void {
    config(['bootstrap.admin' => ['name' => 'First Administrator', 'username' => 'first-admin', 'email' => 'admin@example.org']]);
    Env::getRepository()->set('PORTAL_BOOTSTRAP_PASSWORD', 'Abcd!123');
});

afterEach(function (): void {
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
});

it('initializes only the real core catalog and protected administrator in the selected profile', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('catalog:sync --check')->assertSuccessful();
    expect(User::count())->toBe(1)->and(DB::table('roles')->whereNotNull('name_key')->count())->toBe(1);
    $expected = array_keys(PermissionCatalog::availableGlobal());
    $present = DB::table('permissions')->where('guard_name', 'web')->pluck('name')->all();
    expect(array_diff($expected, $present))->toBe([]);
    expect(User::sole()->getAllPermissions()->pluck('name')->all())->not->toContain(...PermissionCatalog::RETIRED_GLOBAL);
    expect($present)->not->toContain(...PermissionCatalog::RETIRED_GLOBAL);
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    expect(Schema::hasTable('teams'))->toBe($teams)->and(in_array('teams.view', $expected, true))->toBe($teams);
    if ($teams) {
        expect(DB::table('teams')->count())->toBe(0)->and(DB::table('team_memberships')->count())->toBe(0)->and(DB::table('team_roles')->count())->toBe(0);
    }
});

it('preserves existing IDs, permission values, user settings, custom navigation and grants on repeated synchronization', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    setRuntimeFixture('application', ['name' => 'Customized Portal']);
    $navigation = app(NavigationSettings::class);
    $old = $navigation->current();
    $nodes = $old['navigation'];
    $nodes[] = ['id' => 'group-'.Str::uuid(), 'kind' => 'group', 'parent_id' => null, 'position' => 3, 'label_en' => 'Custom group', 'label_id' => 'Grup kustom', 'icon' => null, 'module_key' => null, 'shown' => true, 'locked' => false];
    DB::transaction(fn () => $navigation->change(User::sole(), $old['version'], $nodes));
    $snapshot = fn (): array => [
        DB::table('permissions')->orderBy('id')->get()->toJson(),
        DB::table('role_has_permissions')->orderBy('permission_id')->get()->toJson(),
        DB::table('settings')->orderBy('id')->get()->toJson(),
        DB::table('settings_revisions')->where('domain', 'navigation')->get()->toJson(),
        DB::table('activity_log')->where('log_name', 'navigation')->get()->toJson(),
        DB::table('access_locks')->get()->toJson(),
    ];
    $before = $snapshot();
    $this->artisan('catalog:sync')->assertSuccessful();
    $this->artisan('catalog:sync --check')->assertSuccessful();
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    expect($snapshot())->toBe($before);
});

it('inserts a missing nonessential core definition without restoring its grant', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    $id = DB::table('permissions')->where('name', 'users.export')->where('guard_name', 'web')->value('id');
    DB::table('role_has_permissions')->where('permission_id', $id)->delete();
    DB::table('permissions')->where('id', $id)->delete();
    $count = DB::table('role_has_permissions')->count();
    $this->artisan('catalog:sync --check')->assertFailed();
    $this->artisan('app:check')->assertFailed();
    expect(DB::table('permissions')->where('name', 'users.export')->exists())->toBeFalse();
    $this->artisan('catalog:sync')->assertSuccessful();
    $new = DB::table('permissions')->where('name', 'users.export')->where('guard_name', 'web')->value('id');
    expect($new)->not->toBeNull()->and(DB::table('role_has_permissions')->where('permission_id', $new)->exists())->toBeFalse()->and(DB::table('role_has_permissions')->count())->toBe($count);
    $this->artisan('catalog:sync --check')->assertSuccessful();
});

it('refuses conflicting existing permission guards without overwriting definitions or privileges', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    DB::table('permissions')->where('name', 'users.export')->update(['guard_name' => 'other']);
    $before = DB::table('permissions')->orderBy('id')->get()->toJson();
    $this->artisan('catalog:sync')->assertFailed();
    expect(DB::table('permissions')->orderBy('id')->get()->toJson())->toBe($before);
});

it('refuses corrupted settings or navigation instead of restoring defaults', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    DB::table('settings')->where('group', 'application')->where('name', 'name')->update(['payload' => json_encode('')]);
    $this->artisan('catalog:sync')->assertFailed();
    expect(DB::table('settings')->where('group', 'application')->where('name', 'name')->value('payload'))->toBe(json_encode(''));
    setRuntimeFixture('application', ['name' => 'Valid Portal']);
    DB::table('settings')->where('group', 'navigation')->where('name', 'tree')->update(['payload' => json_encode([])]);
    $this->artisan('catalog:sync --check')->assertFailed();
    expect(DB::table('settings')->where('group', 'navigation')->where('name', 'tree')->value('payload'))->toBe(json_encode([]));
});

it('never repairs a missing protected core grant or creates schema in catalog commands', function (): void {
    $this->artisan('catalog:sync')->assertFailed();
    expect(Schema::hasTable('migrations'))->toBeFalse();
    $this->artisan('app:install')->assertSuccessful();
    $id = DB::table('permissions')->where('name', 'roles.manage')->value('id');
    DB::table('role_has_permissions')->where('permission_id', $id)->delete();
    $this->artisan('catalog:sync')->assertFailed();
    $this->artisan('app:check')->assertFailed();
    expect(DB::table('role_has_permissions')->where('permission_id', $id)->exists())->toBeFalse()->and(User::count())->toBe(1);
});

it('keeps explicitly imported retired grants inert without resurrecting old Catalog tables', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    $admin = User::sole();
    foreach (PermissionCatalog::RETIRED_GLOBAL as $name) {
        Permission::findOrCreate($name, 'web');
    }
    $admin->roles()->sole()->givePermissionTo(PermissionCatalog::RETIRED_GLOBAL);
    $before = DB::table('role_has_permissions')->orderBy('permission_id')->get()->toJson();
    $evidence = DB::table('activity_log')->get()->toJson();
    expect(Schema::hasTable('portal_catalog_state'))->toBeFalse()->and(Schema::hasTable('portal_catalog_sync_plans'))->toBeFalse();
    $this->artisan('catalog:sync --check')->assertSuccessful();
    $this->artisan('catalog:sync')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    expect(DB::table('role_has_permissions')->orderBy('permission_id')->get()->toJson())->toBe($before);
    expect(DB::table('activity_log')->get()->toJson())->toBe($evidence);
    expect(Schema::hasTable('portal_catalog_state'))->toBeFalse()->and(Schema::hasTable('portal_catalog_sync_plans'))->toBeFalse();
    expect(app(PortalSession::class)->grantedCapabilities($admin->fresh()))->not->toContain(...PermissionCatalog::RETIRED_GLOBAL);
});
