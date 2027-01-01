<?php

use App\Models\Activity;
use App\Models\User;
use App\Services\Audit\ActivityRecorder;
use App\Services\Audit\AdministrationActivity;
use App\Services\Audit\PreserveActivityLog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

it('uses one UUID activity evidence row with explicit independent projection flags and no ambient causer', function (): void {
    $actor = User::factory()->create();
    $target = User::factory()->create();
    DB::transaction(function () use ($actor, $target): void {
        app(AdministrationActivity::class)->account($actor, 'recovery_codes_viewed');
        app(AdministrationActivity::class)->user($actor, $target, 'account_deactivated', 'Synthetic private reason');
        app(ActivityRecorder::class)->record('catalog', 'updated', null, 'modules', 'navigation');
    });
    $rows = Activity::query()->whereIn('log_name', ['account', 'user', 'catalog'])->get();
    $account = $rows->firstWhere('log_name', 'account');
    $user = $rows->firstWhere('log_name', 'user');
    $system = $rows->firstWhere('log_name', 'catalog');
    expect($account->getKey())->toMatch('/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/')
        ->and($account->activity_visible)->toBeFalse()
        ->and($account->audit_visible)->toBeTrue()
        ->and($account->causer->getKey())->toBe($actor->getKey())
        ->and($user->activity_visible)->toBeTrue()
        ->and($user->audit_visible)->toBeTrue()
        ->and($user->subject->getKey())->toBe($target->getKey())
        ->and($system->causer_id)->toBeNull()
        ->and($system->actor_kind)->toBe('system');
    expect(Crypt::decryptString($user->getProperty('reason_ciphertext')))->toBe('Synthetic private reason')
        ->and($user->toJson())->not->toContain('reason_ciphertext', 'Synthetic private reason')
        ->and(DB::table('activity_log')->where('id', $user->getKey())->value('properties'))->not->toContain('Synthetic private reason');
});

it('rolls activity evidence back with the mutation and denies unknown events and disabled buffering', function (): void {
    $actor = User::factory()->create();
    $count = Activity::query()->count();
    expect(fn () => DB::transaction(function () use ($actor): void {
        app(AdministrationActivity::class)->account($actor, 'sessions_revoked_others');
        throw new RuntimeException('Synthetic mutation rollback');
    }))->toThrow(RuntimeException::class);
    expect(Activity::query()->count())->toBe($count);
    expect(fn () => DB::transaction(fn () => app(AdministrationActivity::class)->account($actor, 'not_registered')))->toThrow(LogicException::class);
    config(['activitylog.buffer.enabled' => true]);
    expect(fn () => DB::transaction(fn () => app(AdministrationActivity::class)->account($actor, 'sessions_revoked_others')))->toThrow(LogicException::class);
    config(['activitylog.buffer.enabled' => false, 'activitylog.enabled' => false]);
    expect(fn () => DB::transaction(fn () => app(AdministrationActivity::class)->account($actor, 'sessions_revoked_others')))->toThrow(LogicException::class);
    expect(Activity::query()->count())->toBe($count);
});

it('never writes raw role text or unknown permissions and blocks ordinary edits and cleanup', function (): void {
    $actor = User::factory()->create();
    $role = Role::create(['name' => 'Synthetic activity evidence']);
    DB::transaction(fn () => app(AdministrationActivity::class)->role($actor, (int) $role->getKey(), 'role_updated',
        ['name' => 'Old name', 'description' => 'PRIVATE OLD TEXT', 'permissions' => ['modules.manage', 'synthetic.unknown']],
        ['name' => 'New name', 'description' => 'PRIVATE NEW TEXT', 'permissions' => ['users.view'], 'secret' => 'NEVER RECORD'], 2));
    $activity = Activity::query()->where('log_name', 'role')->where('target_ref', (string) $role->getKey())->firstOrFail();
    $changes = $activity->attribute_changes->toArray();
    expect($changes['role.name'])->toBe(['before' => null, 'after' => 'Changed'])
        ->and($changes['permissions.added'])->toBe(['before' => null, 'after' => 'users.view'])
        ->and(json_encode($changes))->not->toContain('PRIVATE OLD TEXT', 'PRIVATE NEW TEXT', 'synthetic.unknown', 'NEVER RECORD');
    expect(fn () => $activity->forceFill(['description' => 'changed'])->save())->toThrow(LogicException::class);
    expect(fn () => $activity->delete())->toThrow(LogicException::class);
    expect(fn () => app(PreserveActivityLog::class)->execute(1))->toThrow(LogicException::class);
    expect(Activity::query()->whereKey($activity->getKey())->exists())->toBeTrue();
});
