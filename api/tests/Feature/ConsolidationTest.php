<?php

use App\Actions\Announcements\StoreAnnouncementReadReceipt;
use App\Models\User;
use App\Services\Account\AccountPreferences;
use App\Services\Installation\InstallationProfile;
use App\Services\Notifications\NotificationPreferences;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

it('rejects older installation markers at runtime', function (int $version): void {
    DB::statement(DB::getDriverName() === 'pgsql' ? 'DROP TRIGGER installation_identity_immutable ON installation_identity' : 'DROP TRIGGER installation_identity_immutable_update');
    DB::table('installation_identity')->update(['schema_contract' => $version]);
    expect(fn () => app(InstallationProfile::class)->verifyMarker())->toThrow(RuntimeException::class);
})->with([2, 3, 4]);

it('rejects a current marker on a partial installation', function (string $table, string $index): void {
    Schema::table($table, fn ($blueprint) => $blueprint->dropIndex($index));
    expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class, 'Missing consolidation index.');
    $this->artisan('app:check')->assertFailed();
})->with([
    ['announcements', 'announcement_due_idx'],
    ['announcement_recipients', 'announcement_reader_page_idx'],
]);

it('refuses readiness if role deletion protection is missing', function (): void {
    DB::statement(DB::getDriverName() === 'pgsql'
        ? 'DROP TRIGGER protect_defined_role_delete ON roles'
        : 'DROP TRIGGER protect_defined_role_delete');
    expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class, 'Missing role protection.');
    $this->artisan('app:check')->assertFailed();
});

it('keeps independent personal and notification presence, versions and timestamps', function (): void {
    [$empty, $personal, $notice, $both] = User::factory()->count(4)->create();
    $personal->preferences()->create(['locale' => null, 'timezone' => null, 'appearance' => null]);
    $both->preferences()->create(['locale' => 'id']);
    foreach ([$notice, $both] as $user) {
        DB::table('user_preferences')->upsert([['user_id' => $user->id, 'notice_version' => 7, 'news_email_version' => 9,
            'notice_created_at' => '2025-01-01 00:00:00', 'chat_push_enabled' => false]], ['user_id'], ['notice_version', 'news_email_version', 'notice_created_at', 'chat_push_enabled']);
    }
    expect($empty->preferences()->exists())->toBeFalse()
        ->and($personal->preferences()->sole()->locale)->toBeNull()
        ->and($notice->preferences()->exists())->toBeFalse()
        ->and($both->preferences()->sole()->locale)->toBe('id')
        ->and(app(NotificationPreferences::class)->current($personal)['version'])->toBe(1);
    app(AccountPreferences::class)->update($notice, ['locale' => 'id', 'timezone' => 'UTC', 'appearance' => 'dark']);
    $row = DB::table('user_preferences')->where('user_id', $notice->id)->sole();
    expect($row->notice_version)->toEqual(7)->and($row->news_email_version)->toEqual(9)
        ->and($row->notice_created_at)->toBe('2025-01-01 00:00:00')->and((bool) $row->chat_push_enabled)->toBeFalse();
    DB::transaction(function () use ($personal): void {
        User::query()->lockForUpdate()->findOrFail($personal->id);
        app(NotificationPreferences::class)->storeLocked($personal, 1, ['notice_version' => 2, 'news_push_enabled' => false, 'notice_updated_at' => now()]);
    });
    expect($personal->preferences()->sole()->locale)->toBeNull();
    $notice->delete();
    $this->assertDatabaseMissing('user_preferences', ['user_id' => $notice->id]);
});

it('blocks defined role deletion before Spatie detaches grants and at the database boundary', function (): void {
    $user = User::factory()->create();
    $role = Role::findOrCreate('Protected fixture', 'web');
    $role->givePermissionTo('users.view');
    $user->assignRole($role);
    DB::table('roles')->where('id', $role->id)->update(['name_key' => 'protected fixture', 'version' => 1, 'definition_version' => 1]);
    expect(fn () => $role->delete())->toThrow(RuntimeException::class);
    $this->assertDatabaseHas('model_has_roles', ['role_id' => $role->id, 'model_id' => $user->id]);
    $this->assertDatabaseHas('role_has_permissions', ['role_id' => $role->id]);
    expect(Role::findOrCreate('Plain fixture', 'web')->delete())->toBeTrue();
    expect(fn () => DB::transaction(fn () => DB::table('roles')->where('id', $role->id)->delete()))->toThrow(QueryException::class);
    expect(fn () => DB::transaction(fn () => DB::table('roles')->where('id', $role->id)->update(['name_key' => null])))->toThrow(QueryException::class);
});

it('keeps late readers outside delivery and cascades reader exports with their generation', function (): void {
    [$author,$reader] = User::factory()->count(2)->create();
    $id = (string) Str::uuid7();
    DB::table('announcements')->insert(['id' => $id, 'scope_kind' => 'global', 'status' => 'published', 'publish_generation' => 1, 'title' => 'Fixture', 'body_markdown' => 'Test', 'expiry_days' => 1, 'created_by' => $author->id, 'updated_by' => $author->id]);
    (new StoreAnnouncementReadReceipt)->execute($id, 1, $reader->id);
    $first = DB::table('announcement_recipients')->sole();
    $this->travel(1)->minute();
    (new StoreAnnouncementReadReceipt)->execute($id, 1, $reader->id);
    expect(DB::table('announcement_recipients')->sole()->first_read_at)->toBe($first->first_read_at)
        ->and((bool) $first->snapshot)->toBeFalse()
        ->and($first->push_state)->toBe('skipped')
        ->and(DB::table('announcement_recipients')->where('snapshot', true)->count())->toBe(0);
    $notice = (string) Str::uuid7();
    DB::table('account_notices')->insert(['id' => $notice, 'user_id' => $reader->id, 'type' => 'account.news_published', 'created_at' => now()]);
    expect(fn () => DB::transaction(fn () => DB::table('announcement_notice_sources')->insert(['notice_id' => $notice, 'announcement_id' => $id, 'publish_generation' => 1, 'user_id' => $reader->id, 'actor_access_revision' => 1, 'news_policy_version' => 1])))->toThrow(QueryException::class);
    $export = ['id' => (string) Str::uuid7(), 'actor_user_id' => $author->id, 'scope_key' => 'app', 'projection' => 'news-readers', 'state' => 'queued', 'encrypted_filters' => 'fixture', 'expires_at' => now()->addDay()];
    expect(fn () => DB::transaction(fn () => DB::table('operation_exports')->insert($export)))->toThrow(QueryException::class);
    DB::table('operation_exports')->insert($export + ['announcement_id' => $id, 'publish_generation' => 1, 'actor_access_revision' => 1]);
    DB::table('announcements')->where('id', $id)->delete();
    $this->assertDatabaseCount('operation_exports', 0);
    $this->assertDatabaseCount('announcement_recipients', 0);
});
