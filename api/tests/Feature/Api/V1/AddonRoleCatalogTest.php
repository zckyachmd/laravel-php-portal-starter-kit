<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppRoleDirectory;
use App\Services\Access\PermissionCatalog;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonRuntimeRegistry;
use App\Services\Teams\TeamAccess;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

/** Only synthetic in-memory fixtures invoke registration and reviewed mutation. */
it('keeps historical bootstrap separate from registered add-on role settings and exact delegation', function (AddonKey $addon): void {
    if (app(AddonRuntimeRegistry::class)->find($addon) === null) {
        $this->markTestSkipped('Add-on adapter is not yet included in isolated source.');
    }
    $key = $addon === AddonKey::Chat ? 'settings.chat.view' : 'settings.announcements.view';
    $manage = $addon === AddonKey::Chat ? 'settings.chat.manage' : 'settings.announcements.manage';
    $registered = app(AddonPermissions::class);
    expect(RuntimePermissionCatalog::addonGlobal($addon))->toBe([])
        ->and(RuntimePermissionCatalog::global())->not->toHaveKey($key);
    DB::table('permissions')->insert(['name' => $key, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
    expect(RuntimePermissionCatalog::addonGlobal($addon))->toBe([]);
    $actor = User::factory()->create();
    $role = Role::create(['name' => 'Synthetic protected operator', 'guard_name' => 'web']);
    $role->syncPermissions(array_keys(PermissionCatalog::availableGlobal()));
    $actor->assignRole($role);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($role->name), 'version' => 1, 'system_kind' => 'super_admin']);
    $session = ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp];
    $this->actingAs($actor, 'web')->withSession($session);
    $page = $this->getJson('/api/v1/roles')->assertOk()->json('permission_groups');
    expect(collect($page)->flatMap(fn ($group) => $group['permissions'])->pluck('key')->all())->not->toContain($key);
    $this->postJson('/api/v1/roles', ['name' => 'Synthetic optional role', 'description' => null, 'permissions' => [$key]])->assertUnprocessable();
    DB::transaction(function () use ($registered, $addon): void {
        AccessMutationLock::acquire();
        $registered->register($addon);
    });
    expect(RuntimePermissionCatalog::addonGlobal($addon))->toHaveKey($key)
        ->and(PermissionCatalog::availableGlobal())->not->toHaveKey($key)
        ->and($role->fresh()->permissions()->pluck('name')->all())->not->toContain($key);
    $page = $this->getJson('/api/v1/roles')->assertOk()->json('permission_groups');
    $item = collect($page)->flatMap(fn ($group) => $group['permissions'])->firstWhere('key', $key);
    expect($item['grantable'])->toBeFalse();
    if ($addon === AddonKey::News) {
        $group = collect($page)->firstWhere('key', 'announcements');
        expect($group['label_en'])->toBe('Announcements')
            ->and($group['label_id'])->toBe('Pengumuman')
            ->and($item['label_en'])->toBe('View Announcement settings')
            ->and($item['label_id'])->toBe('Lihat pengaturan pengumuman');
    }
    $this->postJson('/api/v1/roles', ['name' => 'Synthetic optional role', 'description' => null, 'permissions' => [$key]])->assertForbidden();
    $args = ['addon' => $addon->value, 'role' => (string) $role->id, 'user' => (string) $actor->id, 'version' => '1', 'change' => 'grant', 'permission' => [$key, $manage]];
    $this->artisan('addons:review-protected-permissions', [...$args, '--no-interaction' => true])->assertExitCode(1);
    $this->artisan('addons:review-protected-permissions', [...$args, 'permission' => ['*']])->assertExitCode(1);
    $this->artisan('addons:review-protected-permissions', [...$args, 'permission' => [$manage]])
        ->expectsConfirmation("Apply only the listed grant changes to protected role {$role->id}, account {$actor->id}, revision 1? This does not enable the add-on.", 'yes')->assertExitCode(1);
    $this->artisan('addons:review-protected-permissions', $args)
        ->expectsConfirmation("Apply only the listed grant changes to protected role {$role->id}, account {$actor->id}, revision 1? This does not enable the add-on.", 'yes')->assertSuccessful();
    $this->assertDatabaseHas('activity_log', ['log_name' => 'role', 'target_ref' => $role->id, 'actor_kind' => 'system', 'event' => 'system_role_addon_permissions_updated', 'revision' => 2]);
    expect($role->fresh()->permissions()->pluck('name')->all())->toContain($key, $manage);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 2]);
    $actor = $actor->fresh();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $page = $this->getJson('/api/v1/roles')->assertOk()->json('permission_groups');
    $item = collect($page)->flatMap(fn ($group) => $group['permissions'])->firstWhere('key', $key);
    expect($item['grantable'])->toBeTrue();
    $this->postJson('/api/v1/roles', ['name' => 'Missing dependency', 'description' => null, 'permissions' => [$manage]])->assertUnprocessable();
    $id = $this->postJson('/api/v1/roles', ['name' => 'Synthetic optional role', 'description' => null, 'permissions' => [$key, $manage]])->assertCreated()->assertJsonPath('assigned_users', 0)->json('id');
    $recipient = User::factory()->create();
    DB::transaction(function () use ($actor, $recipient, $id): void {
        AccessMutationLock::acquire();
        expect(app(AppRoleDirectory::class)->grantLocked($actor, $recipient, $id))->toBeTrue();
        expect(app(AppRoleDirectory::class)->removeLocked($actor, $recipient, $id))->toBeTrue();
    });
    expect($recipient->fresh()->getAllPermissions()->pluck('name')->all())->not->toContain($key);
    $this->artisan('addons:review-protected-permissions', [...$args, 'change' => 'revoke', 'version' => '2'])
        ->expectsConfirmation("Apply only the listed revoke changes to protected role {$role->id}, account {$actor->id}, revision 2? This does not enable the add-on.", 'yes')->assertSuccessful();
    expect($role->fresh()->permissions()->pluck('name')->all())->not->toContain($key, $manage);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 3]);
    expect(fn () => app(AppRoleDirectory::class)->assignable($actor->fresh(), $id))->toThrow(HttpException::class);
    $teams = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace;
    $teamKey = $addon === AddonKey::Chat ? 'team.chat.view' : 'team.announcements.view';
    expect(isset(RuntimePermissionCatalog::team()[$teamKey]))->toBe($teams);
    expect(array_keys(RuntimePermissionCatalog::global()))->not->toContain('chat.oversight.content');
    if ($addon === AddonKey::Chat) {
        expect(isset(RuntimePermissionCatalog::global()['teams.chat.channels.manage']))->toBe($teams);
    }
})->with([AddonKey::Chat, AddonKey::News]);

it('checks live optional grants in the role catalog even when the loaded role has since been archived', function (): void {
    DB::transaction(function (): void {
        AccessMutationLock::acquire();
        app(AddonPermissions::class)->register(AddonKey::News);
    });
    $actor = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    $role = Role::findOrCreate('Synthetic news editor', 'web');
    $role->givePermissionTo(['settings.announcements.view', 'settings.announcements.manage']);
    $actor->assignRole($role);
    DB::table('roles')->where('id', $role->id)->update(['name_key' => 'synthetic news editor', 'version' => 1, 'definition_version' => 1]);
    $grantable = static fn (): bool => collect(PermissionCatalog::groups($actor))
        ->flatMap(fn (array $group) => $group['permissions'])->firstWhere('key', 'settings.announcements.manage')['grantable'];

    expect($grantable())->toBeTrue();
    DB::table('roles')->where('id', $role->id)->update(['archived_at' => now()]);
    expect($grantable())->toBeFalse();
    $actor->givePermissionTo('settings.announcements.manage');
    expect($grantable())->toBeFalse();
    $actor->givePermissionTo('settings.announcements.view');
    expect($grantable())->toBeTrue();
    $actor->revokePermissionTo(PortalSession::ENTRY_PERMISSION);
    expect($grantable())->toBeFalse();
});

it('keeps optional team role definition and grant scope exact, without implicit team-admin permission', function (AddonKey $addon): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        expect(RuntimePermissionCatalog::team())->toBe([]);

        return;
    }
    if (app(AddonRuntimeRegistry::class)->find($addon) === null) {
        $this->markTestSkipped('Add-on adapter is not yet included in isolated source.');
    }
    DB::transaction(function () use ($addon): void {
        AccessMutationLock::acquire();
        app(AddonPermissions::class)->register($addon);
    });
    $key = $addon === AddonKey::Chat ? 'team.chat.view' : 'team.announcements.view';
    $delegate = $addon === AddonKey::Chat ? 'teams.chat.view' : 'announcements.view';
    $admin = User::factory()->create();
    $admin->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'teams.view', 'teams.roles.manage', 'teams.members.manage']);
    $team = Team::create(['name' => 'Synthetic team A', 'description' => 'Fixture'])->refresh();
    $other = Team::create(['name' => 'Synthetic team B', 'description' => 'Fixture'])->refresh();
    $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => $admin->id, 'active' => true, 'team_admin' => true]);
    $otherMember = TeamMembership::create(['team_id' => $other->id, 'user_id' => $admin->id, 'active' => true, 'team_admin' => true]);
    expect(fn () => PermissionCatalog::assertTeamRolePermissions($admin, [$key]))->toThrow(HttpException::class);
    $admin->givePermissionTo($delegate);
    PermissionCatalog::assertTeamRolePermissions($admin->fresh(), [$key]);
    $access = app(TeamAccess::class);
    expect($access->canGrantRoles($admin->fresh(), $team, [$key], TeamAccess::MEMBERS, false))->toBeTrue();
    expect($access->canGrantRoles($admin->fresh(), $team, [$key], TeamAccess::MEMBERS, true))->toBeFalse();
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Optional fixture role']);
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => $key]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $member->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    expect($access->canGrantRoles($admin->fresh(), $team, [$key], TeamAccess::MEMBERS, true))->toBeTrue()
        ->and($access->canGrantRoles($admin->fresh(), $other, [$key], TeamAccess::MEMBERS, true))->toBeFalse();
    $admin->revokePermissionTo($delegate);
    expect(fn () => PermissionCatalog::assertTeamRolePermissions($admin->fresh(), [$key]))->toThrow(HttpException::class);
    $role->update(['active' => false]);
    expect($access->canGrantRoles($admin->fresh(), $team, [$key], TeamAccess::MEMBERS, true))->toBeFalse();
})->with([AddonKey::Chat, AddonKey::News]);
