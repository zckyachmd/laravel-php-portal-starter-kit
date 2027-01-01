<?php

use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Installation\InstallationProfile;
use Database\Seeders\ManagementDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    putenv('PORTAL_MANAGEMENT_DEMO_DATABASE='.DB::connection()->getDatabaseName());
});
afterEach(function (): void {
    putenv('PORTAL_MANAGEMENT_DEMO_DATABASE');
});

function managementDemoAdmin(): User
{
    $actor = User::factory()->create();
    $role = Role::query()->create(['name' => 'Fixture Protected', 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->getKey())->update(['definition_version' => 1, 'name_key' => 'fixture protected', 'version' => 1, 'system_kind' => 'super_admin']);
    $role->syncPermissions(array_keys(PermissionCatalog::availableGlobal()));
    $actor->assignRole($role);

    return $actor;
}

it('creates synthetic management data once, keeps existing accounts and canonical grants, and never sends mail', function (): void {
    Notification::fake();
    Mail::fake();
    $actor = managementDemoAdmin();
    $existing = User::factory()->create();
    $before = $actor->fresh()->getAttributes();
    $beforeExisting = $existing->fresh()->getAttributes();
    $this->seed(ManagementDemoSeeder::class);
    $this->assertDatabaseCount('users', 9);
    $this->assertDatabaseCount('roles', 4);
    $this->assertDatabaseCount('model_has_roles', 3);
    expect($actor->fresh()->getAttributes())->toBe($before);
    expect($existing->fresh()->getAttributes())->toBe($beforeExisting);
    expect(DB::table('roles')->whereNotNull('name_key')->where('system_kind', 'super_admin')->count())->toBe(1);
    $this->assertDatabaseHas('users', ['username' => 'management-demo-sari', 'email_verified_at' => null]);
    expect(User::query()->where('username', 'management-demo-fajar')->sole()->deactivated_at)->not->toBeNull();
    expect(DB::table('roles')->whereNotNull('name_key')->whereNotNull('archived_at')->count())->toBe(1);
    $events = DB::table('activity_log')->where('log_name', 'role')->count();
    if (app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace) {
        $this->assertDatabaseCount('teams', 3);
        $this->assertDatabaseCount('team_memberships', 6);
        expect(DB::table('teams')->where('active', false)->count())->toBe(1);
    } else {
        expect(DB::connection()->getSchemaBuilder()->hasTable('teams'))->toBeFalse();
    }
    $rows = DB::table('users')->orderBy('id')->get()->toJson();
    $lock = DB::table('access_locks')->where('id', 1)->value('sequence');
    $this->seed(ManagementDemoSeeder::class);
    expect(DB::table('users')->orderBy('id')->get()->toJson())->toBe($rows);
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe($events);
    expect(DB::table('access_locks')->where('id', 1)->value('sequence'))->toBe($lock);
    Notification::assertNothingSent();
    Mail::assertNothingSent();
});

it('refuses a reserved identity collision without changing an account or creating partial demo data', function (): void {
    managementDemoAdmin();
    $collision = User::factory()->create(['username' => 'management-demo-raka', 'email' => 'unrelated@example.test']);
    expect(fn () => $this->seed(ManagementDemoSeeder::class))->toThrow(RuntimeException::class, 'Reserved demo identities');
    $this->assertDatabaseCount('users', 2);
    $this->assertDatabaseCount('roles', 1);
    expect($collision->fresh()->email)->toBe('unrelated@example.test');
});

it('refuses unconfirmed target, production, and absence of a protected administrator', function (): void {
    expect(fn () => $this->seed(ManagementDemoSeeder::class))->toThrow(RuntimeException::class, 'existing single eligible');
    managementDemoAdmin();
    putenv('PORTAL_MANAGEMENT_DEMO_DATABASE=wrong-target');
    expect(fn () => $this->seed(ManagementDemoSeeder::class))->toThrow(RuntimeException::class, 'Confirm the exact');
    putenv('PORTAL_MANAGEMENT_DEMO_DATABASE='.DB::connection()->getDatabaseName());
    $this->app->detectEnvironment(fn () => 'production');
    expect(fn () => app(ManagementDemoSeeder::class)->run())->toThrow(RuntimeException::class, 'local/testing only');
    $this->assertDatabaseCount('users', 1);
});
