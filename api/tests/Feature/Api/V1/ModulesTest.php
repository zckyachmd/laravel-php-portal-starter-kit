<?php

use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Audit\SettingsActivity;
use App\Services\Auth\PortalSession;
use App\Services\Modules\ModuleRegistry;
use App\Services\Modules\NavigationSettings;
use App\Services\Modules\NavigationTree;
use App\Services\Settings\AccessSettings;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\AuthenticationSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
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
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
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
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(1);
    $this->patchJson('/api/v1/modules/navigation', ['version' => $version, 'navigation' => $first])->assertConflict();
    $this->patchJson('/api/v1/modules/navigation', ['version' => $version + 1, 'navigation' => array_reverse($saved)])->assertOk()->assertJsonPath('version', $version + 1);
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(1);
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
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(2);
    expect(DB::table('activity_log')->where('log_name', 'navigation')->orderByDesc('revision')->value('causer_id'))->toEqual($user->id);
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
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(0);
});

it('rolls back navigation and revision if the metadata audit cannot commit', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $old = app(NavigationSettings::class)->current();
    DB::transaction(fn () => app(SettingsActivity::class)->navigation($user, $old['version'] + 1));
    expect(fn () => DB::transaction(fn () => app(NavigationSettings::class)->change($user, $old['version'], [...$old['navigation'], navigationContainer('group', null, 3)])))->toThrow(UniqueConstraintViolationException::class);
    expect(app(NavigationSettings::class)->current())->toBe($old);
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(1);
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
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(1);
    $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', $body['version'] + 1);
});

it('installs the exact current canonical navigation without historical audit aliases or grants', function (): void {
    $row = DB::table('settings')->where('group', 'navigation')->where('name', 'tree')->sole();
    expect(json_decode($row->payload, true))->toBeNull()
        ->and((int) DB::table('settings_revisions')->where('domain', 'navigation')->value('version'))->toBe(1);
    expect(Schema::hasTable('navigation_settings'))->toBeFalse();
    $current = app(NavigationSettings::class)->current();
    expect($current['navigation'])->toBe(app(NavigationTree::class)->validate(app(ModuleRegistry::class)->defaults()));
    $operations = array_values(array_filter($current['navigation'], fn (array $node): bool => $node['parent_id'] === 'operations'));
    expect(array_column($operations, 'id'))->toBe(['analytics', 'logs', 'settings']);
    expect(array_column($current['navigation'], 'id'))->not->toContain('settings-access-registration', 'settings-catalog');
    expect(Schema::hasTable('portal_navigation_catalog_changes'))->toBeFalse();
    expect(Schema::hasTable('portal_navigation_changes'))->toBeFalse();
    expect(DB::table('activity_log')->whereIn('log_name', ['catalog', 'navigation'])->count())->toBe(0);
    $this->assertDatabaseCount('model_has_permissions', 0);
    $this->assertDatabaseCount('model_has_roles', 0);
    $this->assertDatabaseCount('role_has_permissions', 0);
});

it('fails closed on corrupted canonical navigation and does not rewrite it or append evidence', function (): void {
    $original = DB::table('settings_revisions')->where('domain', 'navigation')->sole();
    $tree = app(NavigationSettings::class)->current()['navigation'];
    $broken = array_values(array_filter($tree, fn (array $node): bool => $node['id'] !== 'dashboard'));
    DB::table('settings')->where('group', 'navigation')->where('name', 'tree')->update(['payload' => json_encode($broken, JSON_THROW_ON_ERROR)]);
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $this->getJson('/api/v1/modules')->assertStatus(503);
    expect((int) DB::table('settings_revisions')->where('domain', 'navigation')->value('version'))->toBe((int) $original->version);
    expect(json_decode(DB::table('settings')->where('group', 'navigation')->where('name', 'tree')->value('payload'), true))->toBe($broken);
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(0);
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

it('uses the new default system order without replacing an existing saved custom ordering', function (): void {
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE, 'activity.view', 'analytics.view', ApplicationSettings::VIEW]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $fresh = $this->getJson('/api/v1/navigation')->assertOk()->json('navigation');
    expect(array_column(array_filter($fresh, fn (array $node): bool => $node['parent_id'] === 'operations'), 'id'))->toBe(['analytics', 'logs', 'settings']);
    // Stored order is a fixture of the current tree, with the prior
    // allowed Operations sibling order, not a replay of retired migrations.
    $historical = array_map(function (array $node): array {
        if ($node['id'] === 'logs') {
            $node['position'] = 0;
        } elseif ($node['id'] === 'analytics') {
            $node['position'] = 1;
        }

        return $node;
    }, app(ModuleRegistry::class)->defaults());
    $historical = app(NavigationTree::class)->validate($historical);
    DB::table('settings')->where('group', 'navigation')->where('name', 'tree')->update(['payload' => json_encode($historical, JSON_THROW_ON_ERROR)]);
    $old = $this->getJson('/api/v1/modules')->assertOk()->json();
    expect(array_column(array_filter($old['navigation'], fn (array $node): bool => $node['parent_id'] === 'operations'), 'id'))->toBe(['logs', 'analytics', 'settings']);
    $this->patchJson('/api/v1/modules/navigation', ['version' => $old['version'], 'navigation' => $old['navigation']])->assertOk()->assertJsonPath('version', $old['version']);
    $new = app(NavigationTree::class)->validate(app(ModuleRegistry::class)->defaults());
    $this->patchJson('/api/v1/modules/navigation', ['version' => $old['version'], 'navigation' => $new])->assertUnprocessable();
    expect(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(0);
});

it('projects Roles for either authorized definition scope without granting the other scope', function (): void {
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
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

it('reads the navigation policy and revision together and leaves null defaults untouched on no-op', function (): void {
    $navigation = app(NavigationSettings::class);
    DB::enableQueryLog();
    $current = $navigation->current();
    $snapshots = collect(DB::getQueryLog())->filter(fn (array $query): bool => str_contains($query['query'], 'settings_revisions') && str_contains($query['query'], 'property') && in_array('navigation', $query['bindings'], true) && in_array('tree', $query['bindings'], true));
    DB::disableQueryLog();
    expect($snapshots)->toHaveCount(1);
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    expect(DB::transaction(fn () => $navigation->change($actor, $current['version'], $current['navigation'])))->toBe($current);
    expect(json_decode(DB::table('settings')->where('group', 'navigation')->where('name', 'tree')->value('payload'), true))->toBeNull()
        ->and(DB::table('settings_revisions')->where('domain', 'navigation')->value('version'))->toEqual(1)
        ->and(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(0);
});

it('rejects missing, locked or extra navigation settings instead of changing the version or tree', function (string $fault): void {
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $current = app(NavigationSettings::class)->current();
    $property = DB::table('settings')->where('group', 'navigation')->where('name', 'tree');
    match ($fault) {
        'missing' => $property->delete(),
        'locked' => $property->update(['locked' => true]),
        'extra' => DB::table('settings')->insert(['group' => 'navigation', 'name' => 'unexpected', 'payload' => 'null', 'locked' => false]),
        'missing_revision' => DB::table('settings_revisions')->where('domain', 'navigation')->delete(),
    };
    $before = [DB::table('settings')->where('group', 'navigation')->get()->toJson(), DB::table('settings_revisions')->where('domain', 'navigation')->get()->toJson()];
    $this->getJson('/api/v1/modules')->assertStatus(503);
    $this->patchJson('/api/v1/modules/navigation', ['version' => $current['version'], 'navigation' => $current['navigation']])->assertStatus(503);
    expect([DB::table('settings')->where('group', 'navigation')->get()->toJson(), DB::table('settings_revisions')->where('domain', 'navigation')->get()->toJson()])->toBe($before)
        ->and(DB::table('activity_log')->where('log_name', 'navigation')->count())->toBe(0);
})->with(['missing', 'locked', 'extra', 'missing_revision']);

it('rolls back navigation revision, typed document and audit together', function (): void {
    $navigation = app(NavigationSettings::class);
    $actor = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $current = $navigation->current();
    $changed = [...$current['navigation'], navigationContainer('group', null, 3)];
    $before = [DB::table('settings')->where('group', 'navigation')->get()->toJson(), DB::table('settings_revisions')->where('domain', 'navigation')->get()->toJson(), DB::table('activity_log')->where('log_name', 'navigation')->get()->toJson()];
    expect(fn () => DB::transaction(function () use ($navigation, $actor, $current, $changed): void {
        $saved = $navigation->change($actor, $current['version'], $changed);
        expect($saved['version'])->toBe($current['version'] + 1);
        throw new RuntimeException('fixture rollback');
    }))->toThrow(RuntimeException::class, 'fixture rollback');
    expect([DB::table('settings')->where('group', 'navigation')->get()->toJson(), DB::table('settings_revisions')->where('domain', 'navigation')->get()->toJson(), DB::table('activity_log')->where('log_name', 'navigation')->get()->toJson()])->toBe($before);
});
