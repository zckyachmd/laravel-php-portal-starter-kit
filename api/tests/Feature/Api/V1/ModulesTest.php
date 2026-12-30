<?php

use App\Auth\AccessSettings;
use App\Auth\AuthenticationSettings;
use App\Auth\PortalSession;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Modules\ActivatedAccessNavigationRegistry;
use App\Modules\AuthenticationNavigationConsolidation;
use App\Modules\LegacyAccessNavigationRegistry;
use App\Modules\ModuleRegistry;
use App\Modules\NavigationCatalogActivation;
use App\Modules\NavigationSettings;
use App\Modules\NavigationTree;
use App\Modules\OperationsNavigationActivation;
use App\Modules\RuntimeSettingsNavigationActivation;
use App\Modules\RuntimeSettingsNavigationRegistry;
use App\Modules\UnifiedAuthenticationNavigationRegistry;
use App\Services\Settings\ApplicationSettings;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function moduleActor(array $permissions = []): User
{
    $user = User::factory()->create();
    $user->givePermissionTo(Permission::findOrCreate(PortalSession::ENTRY_PERMISSION, 'web'));
    foreach ($permissions as $permission) {
        $user->givePermissionTo(Permission::findOrCreate($permission, 'web'));
    }

    return $user;
}

function navigationContainer(string $kind, ?string $parent, int $position): array
{
    return [
        'id' => $kind.'-'.Str::uuid7(), 'kind' => $kind, 'parent_id' => $parent, 'position' => $position,
        'label_en' => 'Resources', 'label_id' => 'Sumber daya', 'icon' => $kind,
        'module_key' => null, 'shown' => true, 'locked' => false,
    ];
}

it('keeps catalogue and projection separate and grants no new privileges by migration', function (): void {
    $this->getJson('/api/v1/modules')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson('/api/v1/navigation')->assertUnauthorized();
    $user = moduleActor();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->getJson('/api/v1/modules')->assertForbidden();
    $this->patchJson('/api/v1/modules/navigation', [])->assertForbidden();
    $response = $this->getJson('/api/v1/navigation')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->json();
    expect(array_column($response['navigation'], 'id'))->toBe(['workspace', 'dashboard']);
    expect($response['navigation'][1])->not->toHaveKeys(['module_key', 'permission', 'availability', 'shown']);
    expect($user->getAllPermissions()->pluck('name')->all())->toBe([PortalSession::ENTRY_PERMISSION]);
});

it('shows real registered modules and unavailable planned entries only to catalogue readers', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ApplicationSettings::VIEW]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $body = $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', app(NavigationSettings::class)->current()['version'])->assertJsonPath('can_manage', false)->json();
    $modules = array_column($body['modules'], null, 'key');
    $teams = ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace;
    expect($modules['teams']['availability'])->toBe($teams ? 'available' : 'unavailable');
    expect($modules['teams']['route_key'])->toBe($teams ? 'teams' : null);
    expect($modules['roles']['shown'])->toBeTrue();
    expect($modules['users']['permission'])->toBe('users.view');
    expect($modules['settings-authentication']['permission'])->toBeNull();
    expect($modules['settings-authentication']['permission_any_of'])->toBe([AuthenticationSettings::VIEW, AccessSettings::VIEW]);
    expect($modules)->not->toHaveKey('settings-access-registration');
    expect(array_column(array_filter($body['modules'], fn ($m) => $m['availability'] === 'available'), 'key'))->toBe(['dashboard', ...($teams ? ['teams'] : []), 'roles', 'users', 'modules', 'settings-application', 'settings-authentication', 'logs', 'analytics', 'settings-operations']);
    $projected = $this->getJson('/api/v1/navigation')->assertOk()->json('navigation');
    expect(array_column($projected, 'id'))->toBe(['workspace', 'dashboard', 'administration', 'modules', 'operations', 'settings', 'settings-application']);
    $this->patchJson('/api/v1/modules/navigation', ['version' => $body['version'], 'navigation' => $body['navigation']])->assertForbidden();
});

it('saves versioned group and folder presentation atomically with idempotent unchanged saves', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $body = $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('can_manage', true)->json();
    $group = navigationContainer('group', null, 3);
    $folder = navigationContainer('folder', $group['id'], 0);
    $version = $body['version'];
    $first = [...$body['navigation'], $group, $folder];
    $saved = $this->patchJson('/api/v1/modules/navigation', ['version' => $version, 'navigation' => $first])->assertOk()->assertJsonPath('version', $version + 1)->json('navigation');
    expect(array_column($saved, 'id'))->toContain($group['id'], $folder['id']);
    $this->assertDatabaseCount('portal_navigation_changes', 1);
    $this->patchJson('/api/v1/modules/navigation', ['version' => $version, 'navigation' => $first])->assertConflict();
    $this->patchJson('/api/v1/modules/navigation', ['version' => $version + 1, 'navigation' => array_reverse($saved)])->assertOk()->assertJsonPath('version', $version + 1);
    $this->assertDatabaseCount('portal_navigation_changes', 1);
    $moved = array_map(function (array $node) use ($group, $folder): array {
        if ($node['id'] === $folder['id']) {
            $node['parent_id'] = 'workspace';
            $node['position'] = 1;
            $node['label_en'] = 'Catalogue';
        }
        if ($node['id'] === $group['id']) {
            $node['position'] = 0;
        } elseif ($node['id'] === 'workspace') {
            $node['position'] = 1;
        } elseif ($node['id'] === 'administration') {
            $node['position'] = 2;
        } elseif ($node['id'] === 'operations') {
            $node['position'] = 3;
        }

        return $node;
    }, $saved);
    $changed = $this->patchJson('/api/v1/modules/navigation', ['version' => $version + 1, 'navigation' => $moved])->assertOk()->assertJsonPath('version', $version + 2)->json('navigation');
    expect(array_column($changed, null, 'id')[$folder['id']]['parent_id'])->toBe('workspace');
    // Empty layout metadata never becomes an unauthorized route or empty projected group.
    expect(array_column($this->getJson('/api/v1/navigation')->assertOk()->json('navigation'), 'id'))->toBe(['workspace', 'dashboard', 'administration', 'modules']);
    $this->assertDatabaseCount('portal_navigation_changes', 2);
    expect(DB::table('portal_navigation_changes')->orderByDesc('version')->value('actor_user_id'))->toEqual($user->id);
});

it('rejects malformed or protected changes without modifying version or audit', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $body = $this->getJson('/api/v1/modules')->assertOk()->json();
    $baseline = $body['navigation'];
    $version = $body['version'];
    $index = array_search('dashboard', array_column($baseline, 'id'), true);
    $invalid = [];
    foreach (['shown' => false, 'locked' => false, 'label_en' => 'Changed', 'module_key' => 'users', 'parent_id' => null, 'icon' => 'invalid', 'route_key' => 'not-a-route'] as $key => $value) {
        $bad = $baseline;
        $bad[$index][$key] = $value;
        $invalid[] = $bad;
    }
    $invalid[] = [...$baseline, $baseline[$index]];
    $invalid[] = array_values(array_filter($baseline, fn ($n) => $n['id'] !== 'dashboard'));
    $invalid[] = [...$baseline, navigationContainer('folder', 'missing', 0)];
    $folder = navigationContainer('folder', null, 2);
    $invalid[] = [...$baseline, $folder, navigationContainer('folder', $folder['id'], 0)];
    $invalid[] = [...$baseline, navigationContainer('folder', 'settings', 3)];
    $bad = $baseline;
    $bad[0]['position'] = 9;
    $invalid[] = $bad;
    foreach ($invalid as $attempt => $tree) {
        if ($attempt === 10) {
            $this->travel(61)->seconds();
        }
        $this->patchJson('/api/v1/modules/navigation', ['version' => $version, 'navigation' => $tree])->assertUnprocessable()->assertJsonStructure(['errors']);
    }
    $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', $version);
    $this->assertDatabaseCount('portal_navigation_changes', 0);
});

it('rolls back navigation and revision if the metadata audit cannot commit', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $old = app(NavigationSettings::class)->current();
    DB::table('portal_navigation_changes')->insert([
        'id' => (string) Str::uuid7(), 'actor_user_id' => $user->id, 'version' => $old['version'] + 1,
        'previous_navigation' => json_encode($old['navigation'], JSON_THROW_ON_ERROR),
        'navigation' => json_encode($old['navigation'], JSON_THROW_ON_ERROR), 'created_at' => now(),
    ]);
    expect(fn () => DB::transaction(fn () => app(NavigationSettings::class)->change($user, $old['version'], [...$old['navigation'], navigationContainer('group', null, 3)])))->toThrow(UniqueConstraintViolationException::class);
    expect(app(NavigationSettings::class)->current())->toBe($old);
    $this->assertDatabaseCount('portal_navigation_changes', 1);
});

it('supports a code-owned movable business route fixture without enabling any application feature', function (): void {
    $registry = new class extends ModuleRegistry
    {
        public function modules(): array
        {
            return [
                ...parent::modules(),
                $this->module('synthetic-catalogue', 'Catalogue', 'Katalog', 'Fixture only.', 'Hanya pengujian.', 'synthetic-catalogue', 'synthetic.view', 'book', false),
                $this->module('synthetic-team', 'Team records', 'Catatan tim', 'Fixture only.', 'Hanya pengujian.', 'synthetic-team', 'synthetic.team.view', 'records', false, 'team_shared'),
            ];
        }
    };
    $tree = new NavigationTree($registry);
    $baseline = $tree->validate($registry->defaults());
    $group = navigationContainer('group', null, 3);
    $folder = navigationContainer('folder', $group['id'], 0);
    $folder['icon'] = 'lucide:folder-open';
    $changed = array_map(function ($node) use ($folder) {
        if ($node['id'] === 'synthetic-catalogue') {
            $node['parent_id'] = $folder['id'];
            $node['position'] = 0;
            $node['icon'] = 'lucide:book';
        } elseif ($node['id'] === 'synthetic-team') {
            $node['position'] = 1;
        }

        return $node;
    }, $baseline);
    $validated = $tree->validate([...$changed, $group, $folder]);
    $authorized = [PortalSession::ENTRY_PERMISSION, 'synthetic.view', 'synthetic.team.view'];
    $projection = $tree->project($validated, $authorized);
    expect(array_column($projection, 'route_key'))->toContain('synthetic-catalogue')->not->toContain('synthetic-team');
    expect(array_column($projection, 'icon', 'id')['synthetic-catalogue'])->toBe('lucide:book');
    expect(array_column($projection, 'icon', 'id')[$folder['id']])->toBe('lucide:folder-open');
    expect(array_column($tree->project($validated, [PortalSession::ENTRY_PERMISSION]), 'route_key'))->not->toContain('synthetic-catalogue');
    $hidden = array_map(function ($node) {
        if ($node['id'] === 'synthetic-catalogue') {
            $node['shown'] = false;
        }

        return $node;
    }, $validated);
    expect(array_column($tree->project($tree->validate($hidden), $authorized), 'id'))->not->toContain('synthetic-catalogue', $group['id'], $folder['id']);
    expect($authorized)->toContain('synthetic.view');
    $bad = $validated;
    $bad[0]['id'] = 'unknown';
    expect(fn () => $tree->validate($bad))->toThrow(ValidationException::class);
});

it('accepts the installed canonical Lucide catalogue without rewriting legacy keys', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $body = $this->getJson('/api/v1/modules')->assertOk()->json();
    expect($body['icons'])->toBe(ModuleRegistry::ICONS);
    expect(array_unique($body['icons']))->toHaveCount(count($body['icons']));
    expect($body['icons'])->toContain('book', 'users', 'group', 'cog', 'lucide:book', 'lucide:users', 'lucide:person-wheelchair-mobility', 'lucide:folder-open')
        ->not->toContain('lucide:alarm-check', 'lucide:accessibility', 'lucide:unknown-icon');
    expect(array_slice($body['icons'], 0, 14))->toBe(ModuleRegistry::LEGACY_ICONS);

    $group = navigationContainer('group', null, 3);
    $group['icon'] = 'lucide:person-wheelchair-mobility';
    $folder = navigationContainer('folder', $group['id'], 0);
    $folder['icon'] = 'lucide:folder-open';
    $saved = $this->patchJson('/api/v1/modules/navigation', [
        'version' => $body['version'], 'navigation' => [...$body['navigation'], $group, $folder],
    ])->assertOk()->assertJsonPath('version', $body['version'] + 1)->json('navigation');
    $icons = array_column($saved, 'icon', 'id');
    expect($icons[$group['id']])->toBe('lucide:person-wheelchair-mobility');
    expect($icons[$folder['id']])->toBe('lucide:folder-open');
    expect($icons['dashboard'])->toBe('dashboard');
    expect($icons['settings'])->toBe('settings');
    $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', $body['version'] + 1)->assertJsonPath('navigation', $saved);

    $index = array_search($group['id'], array_column($saved, 'id'), true);
    foreach (['lucide:unknown-icon', 'lucide:alarm-check', 'lucide:Book', 'unknown', str_repeat('a', 65)] as $invalid) {
        $candidate = $saved;
        $candidate[$index]['icon'] = $invalid;
        $this->patchJson('/api/v1/modules/navigation', ['version' => $body['version'] + 1, 'navigation' => $candidate])
            ->assertUnprocessable()->assertJsonValidationErrors(['navigation.'.$index.'.icon']);
    }
    $this->assertDatabaseCount('portal_navigation_changes', 1);
    $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', $body['version'] + 1);
});

it('records the fresh exact system catalogue revision even with null default tree and no grants', function (): void {
    $row = DB::table('portal_navigation_settings')->where('id', 1)->first();
    expect($row->navigation)->toBeNull();
    expect((int) $row->version)->toBe(5);
    $audit = DB::table('portal_navigation_catalog_changes')->orderBy('version')->get();
    expect($audit[0]->actor_kind)->toBe('system');
    expect($audit[0]->source)->toBe('activate_access_modules_v2');
    expect((int) $audit[0]->previous_version)->toBe(1);
    expect((int) $audit[0]->version)->toBe(2);
    expect($audit[0]->teams_mode)->toBe(ProductProfile::TEAMS_MODE->value);
    expect(json_decode($audit[0]->navigation, true))->toBe((new NavigationTree(new ActivatedAccessNavigationRegistry))->validate((new ActivatedAccessNavigationRegistry)->defaults()));
    expect($audit[1]->actor_kind)->toBe('system');
    expect($audit[1]->source)->toBe('unify_authentication_navigation_v3');
    expect((int) $audit[1]->previous_version)->toBe(2);
    expect((int) $audit[1]->version)->toBe(3);
    expect($audit[1]->teams_mode)->toBe(ProductProfile::TEAMS_MODE->value);
    expect(json_decode($audit[1]->previous_navigation, true))->toBe(json_decode($audit[0]->navigation, true));
    expect(json_decode($audit[1]->navigation, true))->toBe((new NavigationTree(new UnifiedAuthenticationNavigationRegistry))->validate((new UnifiedAuthenticationNavigationRegistry)->defaults()));
    expect($audit[2]->source)->toBe('activate_operations_navigation_v4');
    expect((int) $audit[2]->previous_version)->toBe(3);
    expect((int) $audit[2]->version)->toBe(4);
    expect(json_decode($audit[2]->previous_navigation, true))->toBe(json_decode($audit[1]->navigation, true));
    expect($audit[3]->source)->toBe('activate_runtime_settings_v5');
    expect((int) $audit[3]->previous_version)->toBe(4);
    expect((int) $audit[3]->version)->toBe(5);
    expect(json_decode($audit[3]->previous_navigation, true))->toBe(json_decode($audit[2]->navigation, true));
    expect(json_decode($audit[3]->navigation, true))->toBe((new NavigationTree(new RuntimeSettingsNavigationRegistry))->validate((new RuntimeSettingsNavigationRegistry)->defaults()));
    $currentSystem = array_values(array_filter(app(NavigationSettings::class)->current()['navigation'], fn (array $node): bool => $node['parent_id'] === 'operations'));
    expect(array_column($currentSystem, 'id'))->toBe(['analytics', 'logs', 'settings']);
    expect(array_column(json_decode($audit[1]->navigation, true), 'id'))->not->toContain('settings-access-registration');
    $this->assertDatabaseCount('portal_navigation_changes', 0);
    $this->assertDatabaseCount('portal_navigation_catalog_changes', 4);
    $this->assertDatabaseCount('model_has_permissions', 0);
    $this->assertDatabaseCount('model_has_roles', 0);
    $this->assertDatabaseCount('role_has_permissions', 0);
});

it('reconciles only exact historical protected placeholders and preserves custom nodes, ordering and user audit', function (): void {
    $legacy = new LegacyAccessNavigationRegistry;
    $group = navigationContainer('group', null, 0);
    $folder = navigationContainer('folder', $group['id'], 0);
    $folder['icon'] = 'lucide:folder-open';
    $previous = array_map(function (array $node): array {
        if ($node['id'] === 'workspace' || $node['id'] === 'administration') {
            $node['position']++;
        }

        return $node;
    }, $legacy->defaults());
    $before = (new NavigationTree($legacy))->validate([...$previous, $group, $folder]);
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE, 'roles.view', 'users.view', 'teams.view']);
    // Simulate the exact previous installation state in this RefreshDatabase fixture.
    DB::table('portal_navigation_catalog_changes')->delete();
    DB::table('portal_navigation_settings')->where('id', 1)->update(['version' => 5, 'navigation' => json_encode($before, JSON_THROW_ON_ERROR)]);
    DB::table('portal_navigation_changes')->insert(['id' => (string) Str::uuid7(), 'actor_user_id' => $actor->getKey(),
        'version' => 5, 'previous_navigation' => json_encode($legacy->defaults(), JSON_THROW_ON_ERROR), 'navigation' => json_encode($before, JSON_THROW_ON_ERROR), 'created_at' => now()]);
    DB::transaction(fn () => app(NavigationCatalogActivation::class)->apply());
    $row = DB::table('portal_navigation_settings')->where('id', 1)->first();
    expect((int) $row->version)->toBe(6);
    $after = (new NavigationTree(new ActivatedAccessNavigationRegistry))->validate(json_decode($row->navigation, true));
    $expected = array_map(function (array $node): array {
        if (in_array($node['id'], ['roles', 'users'], true)) {
            $node['shown'] = true;
        }
        if ($node['id'] === 'teams' && ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace) {
            $node['shown'] = true;
        }

        return $node;
    }, $before);
    expect($after)->toBe($expected);
    $this->assertDatabaseCount('portal_navigation_changes', 1);
    $this->assertDatabaseHas('portal_navigation_changes', ['version' => 5, 'actor_user_id' => $actor->getKey()]);
    $this->assertDatabaseHas('portal_navigation_catalog_changes', ['version' => 6, 'previous_version' => 5, 'actor_kind' => 'system']);
    DB::transaction(fn () => app(AuthenticationNavigationConsolidation::class)->apply());
    expect((int) DB::table('portal_navigation_settings')->where('id', 1)->value('version'))->toBe(7);
    DB::transaction(fn () => app(OperationsNavigationActivation::class)->apply());
    DB::transaction(fn () => app(RuntimeSettingsNavigationActivation::class)->apply());
    expect(app(NavigationSettings::class)->current()['version'])->toBe(9);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $this->patchJson('/api/v1/modules/navigation', ['version' => 5, 'navigation' => $before])->assertConflict();
    $projection = $this->getJson('/api/v1/navigation')->assertOk()->json('navigation');
    expect(array_column($projection, 'route_key'))->toContain('roles', 'users');
    expect(in_array('teams', array_column($projection, 'route_key'), true))->toBe(ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace);
});

it('refuses to rewrite an invalid historical protected tree with no partial system audit or version change', function (): void {
    $legacy = new LegacyAccessNavigationRegistry;
    $before = $legacy->defaults();
    $index = array_search('roles', array_column($before, 'id'), true);
    $before[$index]['label_en'] = 'Unexpected protected alteration';
    DB::table('portal_navigation_catalog_changes')->delete();
    $encoded = json_encode($before, JSON_THROW_ON_ERROR);
    DB::table('portal_navigation_settings')->where('id', 1)->update(['version' => 7, 'navigation' => $encoded]);
    expect(fn () => DB::transaction(fn () => app(NavigationCatalogActivation::class)->apply()))->toThrow(ValidationException::class);
    expect((int) DB::table('portal_navigation_settings')->where('id', 1)->value('version'))->toBe(7);
    expect(json_decode(DB::table('portal_navigation_settings')->where('id', 1)->value('navigation'), true))->toBe($before);
    $this->assertDatabaseCount('portal_navigation_catalog_changes', 0);
});

it('unifies authentication navigation only for roles with either original view permission without granting another API', function (): void {
    foreach ([[AuthenticationSettings::VIEW], [AccessSettings::VIEW], [AuthenticationSettings::VIEW, AccessSettings::VIEW], []] as $index => $views) {
        $user = User::factory()->create();
        $role = Role::create(['name' => 'Authentication policy fixture '.$index, 'guard_name' => 'web']);
        $role->givePermissionTo([PortalSession::ENTRY_PERMISSION, ...$views]);
        $user->assignRole($role);
        $grants = $user->getAllPermissions()->pluck('name')->sort()->values()->all();
        $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
        $projection = $this->getJson('/api/v1/navigation')->assertOk()->json('navigation');
        $routes = array_values(array_filter(array_column($projection, 'route_key')));
        expect($routes)->toBe($views === [] ? ['dashboard'] : ['dashboard', 'settings-authentication']);
        expect($projection[1])->not->toHaveKey('permission_any_of');
        $this->getJson('/api/v1/settings/authentication')->assertStatus(in_array(AuthenticationSettings::VIEW, $views, true) ? 200 : 403);
        $this->getJson('/api/v1/settings/access-registration')->assertStatus(in_array(AccessSettings::VIEW, $views, true) ? 200 : 403);
        $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1])->assertForbidden();
        $this->patchJson('/api/v1/settings/access-registration', ['registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true, 'version' => 1])->assertForbidden();
        expect($user->fresh()->getAllPermissions()->pluck('name')->sort()->values()->all())->toBe($grants);
    }
});

it('migrates a customized v2 navigation preserving all unrelated nodes positions user audit and permission edges', function (): void {
    $legacy = new ActivatedAccessNavigationRegistry;
    $group = navigationContainer('group', null, 0);
    $folder = navigationContainer('folder', $group['id'], 0);
    $folder['icon'] = 'lucide:folder-open';
    $custom = array_map(function (array $node): array {
        if ($node['id'] === 'workspace' || $node['id'] === 'administration') {
            $node['position']++;
        }

        return $node;
    }, $legacy->defaults());
    $before = (new NavigationTree($legacy))->validate([...$custom, $group, $folder]);
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE, AccessSettings::VIEW]);
    $originalGrants = $actor->getAllPermissions()->pluck('name')->sort()->values()->all();
    $previousSystemAudit = DB::table('portal_navigation_catalog_changes')->where('source', 'activate_access_modules_v2')->first();
    DB::table('portal_navigation_catalog_changes')->whereIn('source', ['unify_authentication_navigation_v3', 'activate_operations_navigation_v4', 'activate_runtime_settings_v5'])->delete();
    DB::table('portal_navigation_settings')->where('id', 1)->update(['version' => 8, 'navigation' => json_encode($before, JSON_THROW_ON_ERROR)]);
    DB::table('portal_navigation_changes')->insert(['id' => (string) Str::uuid7(), 'actor_user_id' => $actor->getKey(),
        'version' => 8, 'previous_navigation' => json_encode($legacy->defaults(), JSON_THROW_ON_ERROR), 'navigation' => json_encode($before, JSON_THROW_ON_ERROR), 'created_at' => now()]);
    $previousUserAudit = DB::table('portal_navigation_changes')->where('version', 8)->first();
    DB::transaction(fn () => app(AuthenticationNavigationConsolidation::class)->apply());
    $v3 = new UnifiedAuthenticationNavigationRegistry;
    $after = (new NavigationSettings($v3, new NavigationTree($v3)))->current();
    expect($after['version'])->toBe(9);
    expect($after['navigation'])->toBe(array_values(array_filter($before, fn (array $node): bool => $node['id'] !== 'settings-access-registration')));
    expect(DB::table('portal_navigation_catalog_changes')->where('source', 'activate_access_modules_v2')->first())->toEqual($previousSystemAudit);
    expect(DB::table('portal_navigation_changes')->where('version', 8)->first())->toEqual($previousUserAudit);
    expect($actor->fresh()->getAllPermissions()->pluck('name')->sort()->values()->all())->toBe($originalGrants);
    $audit = DB::table('portal_navigation_catalog_changes')->where('source', 'unify_authentication_navigation_v3')->first();
    expect($audit->actor_kind)->toBe('system');
    expect((int) $audit->previous_version)->toBe(8);
    expect((int) $audit->version)->toBe(9);
    expect(json_decode($audit->previous_navigation, true))->toBe($before);
    expect(json_decode($audit->navigation, true))->toBe($after['navigation']);
    $this->assertDatabaseCount('portal_navigation_catalog_changes', 2);
    $this->assertDatabaseCount('portal_navigation_changes', 1);
    DB::transaction(fn () => app(OperationsNavigationActivation::class)->apply());
    DB::transaction(fn () => app(RuntimeSettingsNavigationActivation::class)->apply());
    $operations = app(NavigationSettings::class)->current();
    expect($operations['version'])->toBe(11);
    $nodes = array_column($operations['navigation'], null, 'id');
    expect($nodes['administration']['label_en'])->toBe('Management');
    expect($nodes['operations']['label_en'])->toBe('System');
    expect($nodes['settings']['parent_id'])->toBe('operations');
    expect($nodes[$group['id']])->toBe(array_column($after['navigation'], null, 'id')[$group['id']]);
    expect($nodes[$folder['id']])->toBe(array_column($after['navigation'], null, 'id')[$folder['id']]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $this->patchJson('/api/v1/modules/navigation', ['version' => 8, 'navigation' => $before])->assertConflict();
    expect(fn () => DB::transaction(fn () => app(AuthenticationNavigationConsolidation::class)->apply()))->toThrow(RuntimeException::class);
    expect(app(NavigationSettings::class)->current())->toBe($operations);
});

it('refuses an unexpected prior navigation or audit without partial consolidation', function (): void {
    $legacy = new ActivatedAccessNavigationRegistry;
    $before = $legacy->defaults();
    $index = array_search('settings-access-registration', array_column($before, 'id'), true);
    $before[$index]['label_en'] = 'Unexpected protected change';
    DB::table('portal_navigation_catalog_changes')->whereIn('source', ['unify_authentication_navigation_v3', 'activate_operations_navigation_v4', 'activate_runtime_settings_v5'])->delete();
    $encoded = json_encode($before, JSON_THROW_ON_ERROR);
    DB::table('portal_navigation_settings')->where('id', 1)->update(['version' => 2, 'navigation' => $encoded]);
    expect(fn () => DB::transaction(fn () => app(AuthenticationNavigationConsolidation::class)->apply()))->toThrow(ValidationException::class);
    expect((int) DB::table('portal_navigation_settings')->where('id', 1)->value('version'))->toBe(2);
    expect(json_decode(DB::table('portal_navigation_settings')->where('id', 1)->value('navigation'), true))->toBe($before);
    $this->assertDatabaseCount('portal_navigation_catalog_changes', 1);
    DB::table('portal_navigation_catalog_changes')->delete();
    DB::table('portal_navigation_settings')->where('id', 1)->update(['navigation' => null]);
    expect(fn () => DB::transaction(fn () => app(AuthenticationNavigationConsolidation::class)->apply()))->toThrow(RuntimeException::class);
    expect((int) DB::table('portal_navigation_settings')->where('id', 1)->value('version'))->toBe(2);
    expect(DB::table('portal_navigation_settings')->where('id', 1)->value('navigation'))->toBeNull();
    $this->assertDatabaseCount('portal_navigation_catalog_changes', 0);
});

it('uses the new default system order without replacing an existing saved custom ordering', function (): void {
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE, 'activity.view', 'analytics.view', ApplicationSettings::VIEW]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $fresh = $this->getJson('/api/v1/navigation')->assertOk()->json('navigation');
    expect(array_column(array_filter($fresh, fn (array $node): bool => $node['parent_id'] === 'operations'), 'id'))->toBe(['analytics', 'logs', 'settings']);
    $registry = new RuntimeSettingsNavigationRegistry;
    $historical = (new NavigationTree($registry))->validate($registry->defaults());
    DB::table('portal_navigation_settings')->where('id', 1)->update(['navigation' => json_encode($historical, JSON_THROW_ON_ERROR)]);
    $old = $this->getJson('/api/v1/modules')->assertOk()->json();
    expect(array_column(array_filter($old['navigation'], fn (array $node): bool => $node['parent_id'] === 'operations'), 'id'))->toBe(['logs', 'analytics', 'settings']);
    $this->patchJson('/api/v1/modules/navigation', ['version' => $old['version'], 'navigation' => $old['navigation']])->assertOk()->assertJsonPath('version', $old['version']);
    $new = app(NavigationTree::class)->validate(app(ModuleRegistry::class)->defaults());
    $this->patchJson('/api/v1/modules/navigation', ['version' => $old['version'], 'navigation' => $new])->assertUnprocessable();
    $this->assertDatabaseCount('portal_navigation_changes', 0);
});

it('projects Roles for either authorized definition scope without granting the other scope', function (): void {
    $teams = ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace;
    foreach ([
        [['roles.view'], true],
        [[], false],
        [['teams.view'], false],
        [['teams.roles.manage'], false],
        [['teams.view', 'teams.roles.manage'], $teams],
    ] as [$grants, $expected]) {
        $user = moduleActor($grants);
        $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
        $projection = $this->getJson('/api/v1/navigation')->assertOk()->json('navigation');
        expect(in_array('roles', array_column($projection, 'id'), true))->toBe($expected);
        $this->getJson('/api/v1/roles')->assertStatus(in_array('roles.view', $grants, true) ? 200 : 403);
    }
});
