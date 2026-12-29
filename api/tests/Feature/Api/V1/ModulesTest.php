<?php

use App\Auth\ApplicationSettings;
use App\Auth\PortalSession;
use App\Models\User;
use App\Modules\ModuleRegistry;
use App\Modules\NavigationSettings;
use App\Modules\NavigationTree;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Permission;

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
    $body = $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', 1)->assertJsonPath('can_manage', false)->json();
    $modules = array_column($body['modules'], null, 'key');
    expect($modules['teams']['availability'])->toBe('unavailable');
    expect($modules['teams']['route_key'])->toBeNull();
    expect($modules['roles']['shown'])->toBeFalse();
    expect($modules['users']['permission'])->toBeNull();
    expect(array_column(array_filter($body['modules'], fn ($m) => $m['availability'] === 'available'), 'key'))->toBe(['dashboard', 'modules', 'settings-application', 'settings-authentication', 'settings-access-registration']);
    $projected = $this->getJson('/api/v1/navigation')->assertOk()->json('navigation');
    expect(array_column($projected, 'id'))->toBe(['workspace', 'dashboard', 'administration', 'modules', 'settings', 'settings-application']);
    $this->patchJson('/api/v1/modules/navigation', ['version' => 1, 'navigation' => $body['navigation']])->assertForbidden();
});

it('saves versioned group and folder presentation atomically with idempotent unchanged saves', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $body = $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('can_manage', true)->json();
    $group = navigationContainer('group', null, 2);
    $folder = navigationContainer('folder', $group['id'], 0);
    $first = [...$body['navigation'], $group, $folder];
    $saved = $this->patchJson('/api/v1/modules/navigation', ['version' => 1, 'navigation' => $first])->assertOk()->assertJsonPath('version', 2)->json('navigation');
    expect(array_column($saved, 'id'))->toContain($group['id'], $folder['id']);
    $this->assertDatabaseCount('portal_navigation_changes', 1);
    $this->patchJson('/api/v1/modules/navigation', ['version' => 1, 'navigation' => $first])->assertConflict();
    $this->patchJson('/api/v1/modules/navigation', ['version' => 2, 'navigation' => array_reverse($saved)])->assertOk()->assertJsonPath('version', 2);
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
        }

        return $node;
    }, $saved);
    $changed = $this->patchJson('/api/v1/modules/navigation', ['version' => 2, 'navigation' => $moved])->assertOk()->assertJsonPath('version', 3)->json('navigation');
    expect(array_column($changed, null, 'id')[$folder['id']]['parent_id'])->toBe('workspace');
    // Empty layout metadata never becomes an unauthorized route or empty projected group.
    expect(array_column($this->getJson('/api/v1/navigation')->assertOk()->json('navigation'), 'id'))->toBe(['workspace', 'dashboard', 'administration', 'modules']);
    $this->assertDatabaseCount('portal_navigation_changes', 2);
    expect(DB::table('portal_navigation_changes')->orderByDesc('version')->value('actor_user_id'))->toEqual($user->id);
});

it('rejects malformed or protected changes without modifying version or audit', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $baseline = $this->getJson('/api/v1/modules')->assertOk()->json('navigation');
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
        $this->patchJson('/api/v1/modules/navigation', ['version' => 1, 'navigation' => $tree])->assertUnprocessable()->assertJsonStructure(['errors']);
    }
    $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', 1);
    $this->assertDatabaseCount('portal_navigation_changes', 0);
});

it('rolls back navigation and revision if the metadata audit cannot commit', function (): void {
    $user = moduleActor([ModuleRegistry::VIEW, ModuleRegistry::MANAGE]);
    $old = app(NavigationSettings::class)->current();
    DB::table('portal_navigation_changes')->insert([
        'id' => (string) Str::uuid7(), 'actor_user_id' => $user->id, 'version' => 2,
        'previous_navigation' => json_encode($old['navigation'], JSON_THROW_ON_ERROR),
        'navigation' => json_encode($old['navigation'], JSON_THROW_ON_ERROR), 'created_at' => now(),
    ]);
    expect(fn () => DB::transaction(fn () => app(NavigationSettings::class)->change($user, 1, [...$old['navigation'], navigationContainer('group', null, 2)])))->toThrow(UniqueConstraintViolationException::class);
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
    $group = navigationContainer('group', null, 2);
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

    $group = navigationContainer('group', null, 2);
    $group['icon'] = 'lucide:person-wheelchair-mobility';
    $folder = navigationContainer('folder', $group['id'], 0);
    $folder['icon'] = 'lucide:folder-open';
    $saved = $this->patchJson('/api/v1/modules/navigation', [
        'version' => 1, 'navigation' => [...$body['navigation'], $group, $folder],
    ])->assertOk()->assertJsonPath('version', 2)->json('navigation');
    $icons = array_column($saved, 'icon', 'id');
    expect($icons[$group['id']])->toBe('lucide:person-wheelchair-mobility');
    expect($icons[$folder['id']])->toBe('lucide:folder-open');
    expect($icons['dashboard'])->toBe('dashboard');
    expect($icons['settings'])->toBe('settings');
    $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', 2)->assertJsonPath('navigation', $saved);

    $index = array_search($group['id'], array_column($saved, 'id'), true);
    foreach (['lucide:unknown-icon', 'lucide:alarm-check', 'lucide:Book', 'unknown', str_repeat('a', 65)] as $invalid) {
        $candidate = $saved;
        $candidate[$index]['icon'] = $invalid;
        $this->patchJson('/api/v1/modules/navigation', ['version' => 2, 'navigation' => $candidate])
            ->assertUnprocessable()->assertJsonValidationErrors(['navigation.'.$index.'.icon']);
    }
    $this->assertDatabaseCount('portal_navigation_changes', 1);
    $this->getJson('/api/v1/modules')->assertOk()->assertJsonPath('version', 2);
});
