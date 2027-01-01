<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Announcements\AnnouncementPermissionCatalog;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

test('news migration is inert and installation mode determines target table', function () {
    $settings = app(RuntimeSettings::class)->read(AnnouncementSettings::class);
    expect($settings->enabled)->toBeFalse()
        ->and($settings->push_enabled)->toBeFalse()
        ->and($settings->email_enabled)->toBeFalse()
        ->and($settings->default_expiry_days)->toBe(30)
        ->and($settings->archive_retention_days)->toBe(180)
        ->and(app(RuntimeSettings::class)->revision(AnnouncementSettings::group())['version'])->toBe(1)
        ->and(Schema::hasTable('announcements'))->toBeTrue()
        ->and(Schema::hasTable('announcement_recipients'))->toBeTrue()
        ->and(Schema::hasTable('announcement_teams'))->toBe(ProductProfile::teamsMode() === TeamsMode::TeamWorkspace)
        ->and(DB::table('announcements')->count())->toBe(0)
        ->and(DB::table('announcement_recipients')->count())->toBe(0);

    $keys = [...array_keys(AnnouncementPermissionCatalog::SETTINGS), ...array_keys(AnnouncementPermissionCatalog::APPLICATION), ...array_keys(AnnouncementPermissionCatalog::TEAM)];
    expect(array_intersect($keys, array_keys(PermissionCatalog::availableGlobal())))->toBe([])
        ->and(array_intersect($keys, array_keys(PermissionCatalog::availableTeam())))->toBe([])
        ->and(DB::table(config('permission.table_names.permissions'))->whereIn('name', $keys)->count())->toBe(0);
});

test('news foundation refuses unregistered activation and malformed runtime policy', function () {
    setRuntimeFixture('announcements', ['enabled' => true]);
    expect(fn () => app(AddonPolicy::class)->requireEnabled(AddonKey::News))->toThrow(HttpException::class);
    setRuntimeFixture('announcements', ['enabled' => false, 'default_expiry_days' => 366]);
    expect(fn () => app(RuntimeSettings::class)->read(AnnouncementSettings::class))->toThrow(HttpException::class);
    setRuntimeFixture('announcements', ['default_expiry_days' => 30, 'email_enabled' => true]);
    expect(app(RuntimeSettings::class)->read(AnnouncementSettings::class)->email_enabled)->toBeTrue();
});

test('recipient ledger permits exactly one row per user and publication generation', function () {
    $user = User::factory()->create();
    $id = (string) Str::uuid7();
    DB::table('announcements')->insert([
        'id' => $id, 'scope_kind' => 'global', 'status' => 'published', 'revision' => 2,
        'publish_generation' => 1, 'title' => 'Synthetic fixture', 'body_markdown' => 'Test text.',
        'expiry_days' => 30, 'pinned' => false, 'created_by' => $user->id,
        'updated_by' => $user->id, 'published_at' => now(), 'expires_at' => now()->addDays(30),
        'created_at' => now(), 'updated_at' => now(),
    ]);
    $row = ['announcement_id' => $id, 'publish_generation' => 1, 'user_id' => $user->id, 'recorded_at' => now()];
    DB::table('announcement_recipients')->insert($row);
    expect(DB::table('announcement_recipients')->count())->toBe(1);
    expect(fn () => DB::table('announcement_recipients')->insert($row))->toThrow(QueryException::class);
});
