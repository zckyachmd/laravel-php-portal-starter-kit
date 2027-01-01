<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Installation\CanonicalSchema;
use App\Services\Installation\InstallationProfile;
use App\Services\Installation\MigrationHistory;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use App\Settings\ChatSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

it('creates the exact canonical profile without old tables or add-on grants and keeps migration reruns inert', function (): void {
    $mode = app(InstallationProfile::class)->verify();
    $files = array_keys(app(MigrationHistory::class)->files(app(Migrator::class)));
    expect($files)->toHaveCount(65);
    $expected = collect($files)->map(fn (string $id): string => preg_replace('/^.+_create_(.+)_table$/D', '$1', $id))
        ->reject(fn (string $name): bool => $mode === TeamsMode::SingleWorkspace && in_array($name, CanonicalSchema::TEAM_TABLES, true))
        ->push('migrations')->sort()->values()->all();
    $actual = collect(Schema::getTables())->pluck('name')->reject(fn (string $name) => str_starts_with($name, 'sqlite_'))->sort()->values()->all();
    expect($actual)->toBe($expected)->and(count($actual))->toBe($mode === TeamsMode::TeamWorkspace ? 66 : 56);
    expect(Schema::hasTable('chat_space_visibility'))->toBeFalse();
    expect(collect($actual)->contains(fn (string $name): bool => str_starts_with($name, 'portal_')))->toBeFalse();

    expect(DB::table('migrations')->count())->toBe(65)
        ->and(DB::table('migrations')->distinct()->pluck('batch')->all())->toBe([1])
        ->and(DB::table('users')->count())->toBe(0)
        ->and(DB::table('role_has_permissions')->count())->toBe(0);
    $definitions = [...array_keys(PermissionCatalog::availableGlobal()), 'mail-delivery.view', 'mail-delivery.detail',
        'mail-delivery.recipient.reveal', 'mail-delivery.bcc.view', 'mail-delivery.retry', 'mail-delivery.resend'];
    sort($definitions);
    expect(DB::table('permissions')->where('guard_name', 'web')->orderBy('name')->pluck('name')->all())->toBe($definitions);
    $settings = app(RuntimeSettings::class);
    expect($settings->read(ChatSettings::class)->enabled)->toBeFalse()
        ->and($settings->read(AnnouncementSettings::class)->enabled)->toBeFalse()
        ->and($settings->revision('chat')['version'])->toBe(1)
        ->and($settings->revision('announcements')['version'])->toBe(1)
        ->and(Schema::hasColumn('operation_exports', 'encrypted_xlsx'))->toBeTrue();
    foreach (AddonKey::cases() as $key) {
        expect(app(AddonPermissions::class)->registered($key))->toBeFalse();
    }

    $user = User::factory()->create();
    $role = Role::findOrCreate('Synthetic canonical role', 'web');
    $role->givePermissionTo('users.view');
    $user->assignRole($role);
    $before = DB::table('model_has_roles')->where('model_id', $user->id)->get()->toJson();
    $this->artisan('migrate')->assertSuccessful();
    expect(DB::table('model_has_roles')->where('model_id', $user->id)->get()->toJson())->toBe($before)
        ->and(DB::table('migrations')->count())->toBe(65)
        ->and(DB::table('activity_log')->count())->toBe(0)
        ->and(ProductProfile::schemaContract())->toBe(5);
});
