<?php

use App\Installation\InstallationProfile;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Settings\NewsSettings;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

// A separate memory-only database simulates the deployed history through 45/46;
// this test never migrates or restores the process's ordinary test database.
it('applies 43 and 44 after existing 45 and 46 without replaying history or granting add-ons', function (): void {
    $original = DB::getDefaultConnection();
    $connection = 'addon_rollforward_sqlite';
    config(['database.connections.'.$connection => [
        'driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '', 'foreign_key_constraints' => true,
    ]]);
    DB::setDefaultConnection($connection);
    Schema::clearResolvedInstance('db.schema');
    app(PermissionRegistrar::class)->forgetCachedPermissions();
    try {
        $files = glob(database_path('migrations/*.php'));
        sort($files);
        $optional = array_values(array_filter($files, fn ($path) => preg_match('/_00004[34]_/', basename($path)) === 1));
        $existing = array_values(array_diff($files, $optional));
        expect($optional)->toHaveCount(2);
        expect(Artisan::call('migrate', ['--database' => $connection, '--path' => $existing, '--realpath' => true, '--force' => true]))->toBe(0);
        expect(Schema::hasTable('chat_messages'))->toBeFalse()->and(Schema::hasTable('portal_announcements'))->toBeFalse();
        expect(Schema::hasColumn('portal_operations_exports', 'encrypted_xlsx'))->toBeTrue();
        app(InstallationProfile::class)->verify();
        $user = User::factory()->create(['name' => 'Synthetic rollforward account']);
        $role = Role::findOrCreate('Synthetic rollforward role', 'web');
        $role->givePermissionTo('users.view');
        $user->assignRole($role);
        DB::table('account_notification_preferences')->insert(['user_id' => $user->id, 'version' => 3, 'export_push_enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('settings')->where('group', 'application')->where('name', 'support_phone')->update(['payload' => json_encode('+628123456789', JSON_THROW_ON_ERROR)]);
        $export = (string) Str::uuid7();
        DB::table('portal_operations_exports')->insert(['id' => $export, 'actor_user_id' => $user->id, 'workspace_team_id' => null, 'scope_key' => 'app', 'projection' => 'activity', 'state' => 'ready', 'encrypted_filters' => Crypt::encryptString('synthetic filters'), 'encrypted_csv' => null, 'format' => 'xlsx', 'filename' => 'synthetic.xlsx', 'encrypted_xlsx' => Crypt::encryptString('synthetic marker'), 'row_count' => 1, 'expires_at' => now()->addHour(), 'created_at' => now(), 'updated_at' => now()]);
        $digest = static fn ($rows): string => hash('sha256', json_encode($rows, JSON_THROW_ON_ERROR));
        $snapshot = static function () use ($digest): array {
            return [
                'settings' => $digest(DB::table('settings')->whereNotIn('group', ['chat', 'announcements'])->orderBy('id')->get()),
                'revisions' => $digest(DB::table('portal_settings_revisions')->whereNotIn('domain', ['chat', 'announcements', 'announcements_content'])->orderBy('domain')->get()),
                'users' => $digest(DB::table('users')->orderBy('id')->get()),
                'permissions' => $digest(DB::table('permissions')->orderBy('id')->get()),
                'roles' => $digest(DB::table('roles')->orderBy('id')->get()),
                'grants' => $digest(DB::table('role_has_permissions')->orderBy('role_id')->orderBy('permission_id')->get()),
                'assigned' => $digest(DB::table('model_has_roles')->orderBy('role_id')->orderBy('model_id')->get()),
                'exports' => $digest(DB::table('portal_operations_exports')->orderBy('id')->get()),
                'profile' => $digest(DB::table('portal_installation_profile')->orderBy('id')->get()),
                'history' => $digest(DB::table('migrations')->where('migration', 'not like', '%_000043_%')->where('migration', 'not like', '%_000044_%')->orderBy('id')->get()),
            ];
        };
        $before = $snapshot();
        foreach ($optional as $path) {
            expect(Artisan::call('migrate', ['--database' => $connection, '--path' => [$path], '--realpath' => true, '--force' => true]))->toBe(0);
        }
        expect($snapshot())->toBe($before);
        expect(DB::table('migrations')->count())->toBe(count($files));
        expect(DB::table('account_notification_preferences')->where('user_id', $user->id)->value('version'))->toBe(3);
        expect((bool) DB::table('account_notification_preferences')->where('user_id', $user->id)->value('export_push_enabled'))->toBeTrue();
        expect((bool) DB::table('account_notification_preferences')->where('user_id', $user->id)->value('news_push_enabled'))->toBeFalse();
        expect(app(RuntimeSettings::class)->read(ChatSettings::class)->enabled)->toBeFalse();
        expect(app(RuntimeSettings::class)->read(NewsSettings::class)->enabled)->toBeFalse();
        expect(app(AddonPermissions::class)->registered(AddonKey::Chat))->toBeFalse()->and(app(AddonPermissions::class)->registered(AddonKey::News))->toBeFalse();
        foreach (['chat_messages', 'chat_conversations', 'portal_announcements', 'portal_announcement_recipients'] as $table) {
            expect(DB::table($table)->count())->toBe(0);
        }
        // Idempotent explicit targeted re-run must not execute existing migration 34 or optional files again.
        expect(Artisan::call('migrate', ['--database' => $connection, '--path' => $optional, '--realpath' => true, '--force' => true]))->toBe(0);
        expect($snapshot())->toBe($before)->and(DB::table('migrations')->count())->toBe(count($files));
    } finally {
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        DB::purge($connection);
        DB::setDefaultConnection($original);
        Schema::clearResolvedInstance('db.schema');
    }
});
