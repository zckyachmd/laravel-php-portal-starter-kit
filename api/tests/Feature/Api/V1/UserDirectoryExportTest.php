<?php

use App\Enums\Exports\ExportFormat;
use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Exports\ExportDocument;
use App\Services\Installation\InstallationProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function directoryExporter(array $permissions): User
{
    $actor = User::factory()->create();
    foreach ([PortalSession::ENTRY_PERMISSION, ...$permissions] as $permission) {
        $actor->givePermissionTo(Permission::findOrCreate($permission, 'web'));
    }

    return $actor;
}

function directoryExportSession(User $actor): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)];
}

it('requires both the current directory view and explicit export grants', function (): void {
    $input = ['filters' => [], 'columns' => ['name']];
    $this->postJson('/api/v1/users/export', $input)->assertUnauthorized();
    $reader = directoryExporter(['users.view']);
    $this->withSession(directoryExportSession($reader))->actingAs($reader, 'web')->postJson('/api/v1/users/export', $input)->assertForbidden();
    $exportOnly = directoryExporter(['users.export']);
    $this->withSession(directoryExportSession($exportOnly))->actingAs($exportOnly, 'web')->postJson('/api/v1/users/export', $input)->assertForbidden();
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->count())->toBe(0);
});

it('exports the whole filtered and chronologically sorted set using selected safe columns and the effective timezone', function (): void {
    $actor = directoryExporter(['users.view', 'users.export']);
    $actor->preferences()->updateOrCreate([], ['timezone' => 'Asia/Jakarta']);
    $role = Role::findOrCreate('QA Directory Role', 'web');
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => 'qa directory role', 'version' => 1]);
    $first = User::factory()->create(['name' => '=Export QA newer', 'email' => 'private-newer@example.test']);
    $first->forceFill(['last_sign_in_at' => '2026-12-28 08:30:00'])->save();
    $first->assignRole($role);
    $second = User::factory()->create(['name' => 'Export QA older', 'email' => 'private-older@example.test']);
    $second->forceFill(['last_sign_in_at' => '2026-12-28 06:30:00'])->save();
    $second->assignRole($role);
    $null = User::factory()->create(['name' => 'Export QA undated']);
    $null->assignRole($role);
    $inactive = User::factory()->create(['name' => 'Export QA inactive']);
    $inactive->forceFill(['deactivated_at' => now()])->save();
    $inactive->assignRole($role);
    User::factory()->create(['name' => 'Export QA different role']);
    $filters = ['q' => 'Export QA', 'status' => 'active', 'role_id' => (string) $role->id, 'sort' => 'last_sign_in', 'direction' => 'desc'];
    $this->withSession(directoryExportSession($actor))->actingAs($actor, 'web');
    $this->getJson('/api/v1/users?'.http_build_query([...$filters, 'per_page' => 1]))->assertOk()->assertJsonPath('meta.total', 3)->assertJsonPath('data.0.id', (string) $first->id);

    $this->freezeTime();
    $response = $this->postJson('/api/v1/users/export', ['filters' => $filters, 'columns' => ['name', 'status', 'last_sign_in_at', 'app_roles']]);
    $response->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8')->assertHeader('Content-Disposition', 'attachment; filename="'.ExportDocument::filename('users-directory', now()->setTimezone('Asia/Jakarta'), ExportFormat::Csv).'"')->assertHeader('Cache-Control', 'no-store, private');
    $stream = fopen('php://memory', 'w+b');
    fwrite($stream, $response->getContent());
    rewind($stream);
    $records = [];
    while (($row = fgetcsv($stream, null, ',', '"', '')) !== false) {
        $records[] = $row;
    }
    fclose($stream);

    expect($records)->toBe([
        ['name', 'status', 'last_sign_in_at', 'app_roles'],
        ["'=Export QA newer", 'active', '2026-12-28T15:30:00+07:00', 'QA Directory Role'],
        ['Export QA older', 'active', '2026-12-28T13:30:00+07:00', 'QA Directory Role'],
        ['Export QA undated', 'active', '', 'QA Directory Role'],
    ]);
    expect($response->getContent())->not->toContain('private-newer@example.test', 'private-older@example.test', 'access_revision', 'password');
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->where('causer_id', $actor->id)->where('event', 'users.exported')->where('properties->row_count', 3)->exists())->toBeTrue();
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->count())->toBe(1);
});

it('rejects unexpected columns or pagination and team fields when Teams is off', function (): void {
    $actor = directoryExporter(['users.view', 'users.export']);
    $this->withSession(directoryExportSession($actor))->actingAs($actor, 'web');
    $this->postJson('/api/v1/users/export', ['filters' => [], 'columns' => ['password']])->assertUnprocessable();
    $this->postJson('/api/v1/users/export', ['filters' => ['page' => 1], 'columns' => ['name']])->assertUnprocessable();
    $this->postJson('/api/v1/users/export', ['filters' => [], 'columns' => ['name', 'name']])->assertUnprocessable();
    if (app(InstallationProfile::class)->verifyMarker() === TeamsMode::SingleWorkspace) {
        $this->postJson('/api/v1/users/export', ['filters' => [], 'columns' => ['team_count']])->assertUnprocessable();
    }
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->count())->toBe(0);
});

it('fails closed on more than two thousand matching rows without recording partial export', function (): void {
    $actor = directoryExporter(['users.view', 'users.export']);
    User::factory()->count(2001)->create(['name' => 'Export QA overflow']);
    $this->withSession(directoryExportSession($actor))->actingAs($actor, 'web')
        ->postJson('/api/v1/users/export', ['filters' => ['q' => 'Export QA overflow'], 'columns' => ['name']])
        ->assertUnprocessable()->assertJsonValidationErrors('filters');
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->count())->toBe(0);
});

it('sorts and exports actual registration timestamps independently of sign-in history and preserves nulls', function (): void {
    $actor = directoryExporter(['users.view', 'users.export']);
    $actor->preferences()->updateOrCreate([], ['timezone' => 'Asia/Jakarta']);
    $older = User::factory()->create(['name' => 'Joined fixture older']);
    $newer = User::factory()->create(['name' => 'Joined fixture newer']);
    $unknown = User::factory()->create(['name' => 'Joined fixture unknown']);
    DB::table('users')->where('id', $older->id)->update(['created_at' => '2026-01-10 01:00:00', 'last_sign_in_at' => '2026-12-28 07:00:00']);
    DB::table('users')->where('id', $newer->id)->update(['created_at' => '2026-06-10 02:00:00', 'last_sign_in_at' => '2026-12-28 06:00:00']);
    DB::table('users')->where('id', $unknown->id)->update(['created_at' => null, 'last_sign_in_at' => null]);
    $this->withSession(directoryExportSession($actor))->actingAs($actor, 'web');
    $filters = ['q' => 'Joined fixture', 'sort' => 'created_at', 'direction' => 'desc'];
    $this->getJson('/api/v1/users?'.http_build_query($filters))->assertOk()
        ->assertJsonPath('data.0.id', (string) $newer->id)
        ->assertJsonPath('data.0.created_at', '2026-06-10T02:00:00.000000Z')
        ->assertJsonPath('data.1.id', (string) $older->id)
        ->assertJsonPath('data.2.created_at', null);
    $this->getJson('/api/v1/users?'.http_build_query([...$filters, 'sort' => 'last_sign_in']))->assertOk()->assertJsonPath('data.0.id', (string) $older->id);
    $this->getJson('/api/v1/users/'.$unknown->id)->assertOk()->assertJsonPath('user.created_at', null);
    $response = $this->postJson('/api/v1/users/export', ['filters' => $filters, 'columns' => ['name', 'created_at']])->assertOk();
    expect($response->getContent())->toBe(
        "name,created_at\r\n".'"Joined fixture newer",2026-06-10T09:00:00+07:00'."\r\n".'"Joined fixture older",2026-01-10T08:00:00+07:00'."\r\n".'"Joined fixture unknown",'."\r\n"
    );
});

it('downloads XLSX for authorized directory columns but rejects unregistered formats', function (): void {
    $actor = directoryExporter(['users.view', 'users.export']);
    $actor->preferences()->updateOrCreate([], ['timezone' => 'Asia/Jakarta']);
    $this->actingAs($actor, 'web')->withSession(directoryExportSession($actor));
    User::factory()->create(['name' => 'Safe workbook fixture']);
    $this->postJson('/api/v1/users/export', ['filters' => [], 'columns' => ['name'], 'format' => 'xls'])->assertUnprocessable();
    $response = $this->postJson('/api/v1/users/export', ['filters' => ['q' => 'Safe workbook fixture'], 'columns' => ['name', 'email_verified', 'created_at'], 'format' => 'xlsx'])->assertOk()
        ->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect($response->headers->get('Content-Disposition'))->toMatch('/^attachment; filename="users-directory-\d{8}-\d{6}\+0700\.xlsx"$/');
    expect($response->getContent())->toStartWith("PK\x03\x04");
});
