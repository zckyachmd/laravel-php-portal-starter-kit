<?php

use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Auth\PortalSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

it('omits retired Catalog schema, web routes and runtime capabilities on fresh install', function (): void {
    $actor = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    expect(DB::table('permissions')->whereIn('name', PermissionCatalog::RETIRED_GLOBAL)->count())->toBe(0);
    expect(Schema::hasTable('portal_catalog_sync_plans'))->toBeFalse()->and(Schema::hasTable('portal_catalog_state'))->toBeFalse();
    $id = (string) Str::uuid7();
    $snapshot = static fn (): array => [DB::table('model_has_permissions')->get()->toJson(), DB::table('settings')->where('group', 'navigation')->get()->toJson(), DB::table('settings_revisions')->where('domain', 'navigation')->get()->toJson(), DB::table('activity_log')->get()->toJson()];
    $before = $snapshot();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    expect(app(PortalSession::class)->grantedCapabilities($actor))->toBe([PortalSession::ENTRY_PERMISSION]);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('capabilities', [PortalSession::ENTRY_PERMISSION]);
    $this->getJson('/api/v1/navigation')->assertOk()->assertJsonMissing(['route_key' => 'settings-catalog']);
    $this->getJson('/api/v1/settings/catalog')->assertNotFound();
    $this->postJson('/api/v1/settings/catalog/sync/preview', [])->assertNotFound();
    $this->postJson('/api/v1/settings/catalog/sync/apply', ['plan_id' => $id])->assertNotFound();
    expect($snapshot())->toBe($before);
});

it('hides retired grants from role editors but preserves them during unrelated role updates', function (): void {
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'roles.view', 'roles.manage', 'modules.view', 'modules.manage']);
    $role = Role::create(['name' => 'Synthetic historical role', 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => 'synthetic historical role', 'version' => 1]);
    foreach (PermissionCatalog::RETIRED_GLOBAL as $name) {
        Permission::findOrCreate($name, 'web');
    }
    $role->syncPermissions(['modules.view', ...PermissionCatalog::RETIRED_GLOBAL]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $page = $this->getJson('/api/v1/roles')->assertOk()->json();
    expect($page['items'][0]['permissions'])->toBe(['modules.view']);
    expect(json_encode($page['permission_groups'] ?? $page))->not->toContain('settings.catalog.view', 'settings.catalog.manage');
    $input = ['name' => 'Synthetic updated role', 'description' => null, 'permissions' => ['modules.view', 'modules.manage'], 'version' => 1];
    $this->patchJson('/api/v1/roles/'.$role->id, [...$input, 'permissions' => ['modules.view', 'settings.catalog.view']])->assertUnprocessable();
    $this->patchJson('/api/v1/roles/'.$role->id, $input)->assertOk()->assertJsonPath('permissions', ['modules.manage', 'modules.view']);
    expect($role->fresh()->permissions()->pluck('name')->sort()->values()->all())->toBe(['modules.manage', 'modules.view', 'settings.catalog.manage', 'settings.catalog.view']);
    expect(array_keys(PermissionCatalog::availableGlobal()))->not->toContain(...PermissionCatalog::RETIRED_GLOBAL);
});
