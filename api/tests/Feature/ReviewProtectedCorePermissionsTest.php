<?php

use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\PermissionCatalog;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Operations\OperationEvents;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

function protectedCoreFixture(): array
{
    $user = User::factory()->create();
    $role = Role::create(['name' => 'Synthetic protected administrator', 'guard_name' => 'web']);
    $addonGrants = ['settings.chat.view', 'settings.chat.manage', 'settings.chat.activate', 'settings.announcements.view', 'settings.announcements.manage', 'settings.announcements.activate'];
    DB::transaction(function (): void {
        foreach (AddonKey::cases() as $addon) {
            app(AddonPermissions::class)->register($addon);
        }
    });
    $selected = ['settings.application.view', 'settings.application.manage'];
    $core = array_values(array_diff(array_keys(PermissionCatalog::availableGlobal()), [...$selected, 'settings.authentication.manage']));
    $role->givePermissionTo([...$core, ...$addonGrants]);
    $user->assignRole($role);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($role->name), 'version' => 1, 'system_kind' => 'super_admin']);

    return [$role, $user, $selected, $addonGrants];
}

function protectedCoreArgs(Role $role, User $user, array $permissions, string $version = '1'): array
{
    return ['role' => (string) $role->id, 'user' => (string) $user->id, 'version' => $version, 'permission' => $permissions];
}

function protectedCorePrompt(Role $role, User $user, string $version = '1'): string
{
    return "Grant only the listed core permissions to protected role {$role->id}, account {$user->id}, revision {$version}? Existing grants will be preserved.";
}

it('grants only explicitly reviewed registered core permissions and preserves all six existing add-on grants', function (): void {
    [$role, $user, $selected, $addonGrants] = protectedCoreFixture();
    $existing = $role->permissions()->pluck('name')->sort()->values()->all();
    $expected = collect([...$existing, ...$selected])->unique()->sort()->values()->all();
    $revision = $user->fresh()->access_revision;
    expect(AppAdminInvariant::before()['protected'])->toBe(1);
    $args = protectedCoreArgs($role, $user, $selected);
    $this->artisan('roles:review-protected-core-permissions', [...$args, '--no-interaction' => true])->assertExitCode(1);
    $this->artisan('roles:review-protected-core-permissions', $args)
        ->expectsConfirmation(protectedCorePrompt($role, $user), 'no')->assertExitCode(1);
    expect($role->permissions()->pluck('name')->sort()->values()->all())->toBe($existing);
    $this->artisan('roles:review-protected-core-permissions', $args)
        ->expectsOutput($selected[0])->expectsOutput($selected[1])
        ->expectsConfirmation(protectedCorePrompt($role, $user), 'yes')->assertSuccessful();
    expect($role->permissions()->pluck('name')->sort()->values()->all())->toBe($expected)
        ->and($role->permissions()->pluck('name')->all())->toContain(...$addonGrants)
        ->and($role->permissions()->pluck('name')->all())->not->toContain('settings.authentication.manage')
        ->and($user->fresh()->access_revision)->toBe($revision + 1)
        ->and(AppAdminInvariant::before()['protected'])->toBe(1);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 2, 'definition_version' => 2]);
    $event = DB::table('activity_log')->where('log_name', 'role')->where('event', 'system_role_core_permissions_granted')->sole();
    expect($event->actor_kind)->toBe('system')
        ->and($event->causer_id)->toBeNull()
        ->and($event->revision)->toBe(2)
        ->and(json_decode($event->properties, true)['actor_origin'])->toBe('installer')
        ->and(explode(', ', json_decode($event->attribute_changes, true)['permissions.added']['after']))->toEqualCanonicalizing($selected)
        ->and(OperationEvents::EVENTS['role'])->toHaveKey('system_role_core_permissions_granted');

    $this->artisan('roles:review-protected-core-permissions', $args)
        ->expectsConfirmation(protectedCorePrompt($role, $user), 'yes')->assertExitCode(1);
    $this->artisan('roles:review-protected-core-permissions', protectedCoreArgs($role, $user, $selected, '2'))
        ->expectsConfirmation(protectedCorePrompt($role, $user, '2'), 'yes')->assertSuccessful();
    expect(DB::table('activity_log')->where('log_name', 'role')->where('event', 'system_role_core_permissions_granted')->count())->toBe(1)
        ->and($user->fresh()->access_revision)->toBe($revision + 1);
});

it('rejects unknown, wildcard, add-on, duplicate and unregistered core keys without mutation', function (): void {
    [$role, $user, $selected] = protectedCoreFixture();
    $existing = $role->permissions()->pluck('name')->sort()->values()->all();
    foreach ([['*'], ['settings.unknown.view'], ['settings.chat.view'], [$selected[0], $selected[0]], ['team.activity.view']] as $invalid) {
        $this->artisan('roles:review-protected-core-permissions', protectedCoreArgs($role, $user, $invalid))->assertExitCode(1);
    }
    Permission::query()->where('guard_name', 'web')->where('name', $selected[0])->delete();
    $this->artisan('roles:review-protected-core-permissions', protectedCoreArgs($role, $user, [$selected[0]]))->assertExitCode(1);
    expect($role->permissions()->pluck('name')->sort()->values()->all())->toBe($existing)
        ->and(DB::table('activity_log')->where('log_name', 'role')->where('event', 'system_role_core_permissions_granted')->count())->toBe(0);
});

it('rejects missing dependencies, incorrect account and nonprotected role without granting anything', function (): void {
    [$role, $user, $selected] = protectedCoreFixture();
    $existing = $role->permissions()->pluck('name')->sort()->values()->all();
    $this->artisan('roles:review-protected-core-permissions', protectedCoreArgs($role, $user, [$selected[1]]))
        ->expectsConfirmation(protectedCorePrompt($role, $user), 'yes')->assertExitCode(1);
    $other = User::factory()->create();
    $this->artisan('roles:review-protected-core-permissions', protectedCoreArgs($role, $other, $selected))
        ->expectsConfirmation(protectedCorePrompt($role, $other), 'yes')->assertExitCode(1);
    $normal = Role::create(['name' => 'Ordinary role', 'guard_name' => 'web']);
    DB::table('roles')->where('id', $normal->id)->update(['definition_version' => 1, 'name_key' => 'ordinary role', 'version' => 1]);
    $other->assignRole($normal);
    $this->artisan('roles:review-protected-core-permissions', protectedCoreArgs($normal, $other, $selected))
        ->expectsConfirmation(protectedCorePrompt($normal, $other), 'yes')->assertExitCode(1);
    expect($role->permissions()->pluck('name')->sort()->values()->all())->toBe($existing)
        ->and($normal->permissions()->count())->toBe(0)
        ->and(DB::table('activity_log')->where('log_name', 'role')->where('event', 'system_role_core_permissions_granted')->count())->toBe(0);
});

it('requires explicit mail scope and dependencies while preserving all existing protected grants', function (): void {
    [$role, $user, $selected, $addonGrants] = protectedCoreFixture();
    $existing = $role->permissions()->pluck('name')->sort()->values()->all();
    $mail = ['mail-delivery.view', 'mail-delivery.detail'];
    $prompt = "Grant only the listed Email Delivery permissions to protected role {$role->id}, account {$user->id}, revision 1? Existing grants will be preserved.";
    $this->artisan('roles:review-protected-core-permissions', protectedCoreArgs($role, $user, $mail))->assertExitCode(1);
    $this->artisan('roles:review-protected-core-permissions', [...protectedCoreArgs($role, $user, ['mail-delivery.detail']), '--mail-delivery' => true])
        ->expectsConfirmation($prompt, 'yes')->assertExitCode(1);
    $this->artisan('roles:review-protected-core-permissions', [...protectedCoreArgs($role, $user, [...$mail, $selected[0]]), '--mail-delivery' => true])->assertExitCode(1);
    expect($role->permissions()->pluck('name')->sort()->values()->all())->toBe($existing);
    $this->artisan('roles:review-protected-core-permissions', [...protectedCoreArgs($role, $user, $mail), '--mail-delivery' => true])
        ->expectsConfirmation($prompt, 'yes')->assertSuccessful();
    expect($role->permissions()->pluck('name')->sort()->values()->all())->toBe(collect([...$existing, ...$mail])->sort()->values()->all())
        ->and($role->permissions()->pluck('name')->all())->toContain(...$addonGrants)
        ->and($role->permissions()->pluck('name')->all())->not->toContain('mail-delivery.recipient.reveal', 'mail-delivery.bcc.view');
    $this->assertDatabaseHas('activity_log', ['log_name' => 'role', 'target_ref' => $role->id, 'event' => 'system_role_mail_permissions_granted', 'revision' => 2]);
});
