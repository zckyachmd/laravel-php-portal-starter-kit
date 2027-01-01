<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Installation\BootstrapTeam;
use App\Support\Installation\ProductProfile;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

beforeEach(function (): void {
    config(['bootstrap.admin' => ['name' => 'First Administrator', 'username' => 'first-admin', 'email' => 'admin@example.org'], 'bootstrap.team' => ['name' => null, 'description' => null]]);
    Env::getRepository()->set('PORTAL_BOOTSTRAP_PASSWORD', 'Abcd!123');
});

afterEach(function (): void {
    Env::getRepository()->clear('PORTAL_BOOTSTRAP_PASSWORD');
});

it('leaves the team catalog empty by default and ignores later bootstrap team settings', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    config(['bootstrap.team' => ['name' => 'Later Team', 'description' => str_repeat('invalid', 100)]]);
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:check')->assertSuccessful();
    $this->artisan('app:install --deploy')->assertSuccessful();
    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        expect(Team::count())->toBe(0)->and(DB::table('team_memberships')->count())->toBe(0);
    } else {
        expect(Schema::hasTable('teams'))->toBeFalse();
    }
    expect(User::count())->toBe(1);
});

it('creates exactly the optional fresh team with an initial administrator or refuses it when Teams are disabled', function (): void {
    config(['bootstrap.team' => ['name' => '  Initial Operations  ', 'description' => '  First workspace  ']]);
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->artisan('app:install')->expectsOutput('Bootstrap team settings require the Teams workspace installation profile.')->assertFailed();
        expect(Schema::hasTable('migrations'))->toBeFalse()->and(Schema::hasTable('users'))->toBeFalse();

        return;
    }
    $this->artisan('app:install')->assertSuccessful();
    $team = Team::sole();
    $administrator = User::sole();
    $membership = DB::table('team_memberships')->sole();
    $event = DB::table('activity_log')->where('log_name', 'team')->sole();
    $details = json_decode($event->properties, true, 16, JSON_THROW_ON_ERROR);
    expect($team->name)->toBe('Initial Operations')->and($team->description)->toBe('First workspace')->and($team->active)->toBeTrue()->and($team->access_requests_open)->toBeFalse()
        ->and((string) $membership->team_id)->toBe($team->id)->and((string) $membership->user_id)->toBe((string) $administrator->id)
        ->and((bool) $membership->team_admin)->toBeTrue()->and((bool) $membership->active)->toBeTrue()
        ->and(DB::table('team_roles')->count())->toBe(0)->and(DB::table('team_role_assignments')->count())->toBe(0)
        ->and(DB::table('roles')->whereNotNull('name_key')->count())->toBe(1)->and($event->event)->toBe('team.created')
        ->and((string) $event->causer_id)->toBe((string) $administrator->id)->and($details['actor_origin'])->toBe('installer')
        ->and($details['initial_admin_membership_id'])->toBe($membership->id);
    $before = $team->getAttributes();
    config(['bootstrap.team' => ['name' => 'Changed team', 'description' => 'Changed description']]);
    $this->artisan('app:install')->assertSuccessful();
    $this->artisan('app:install --deploy')->assertSuccessful();
    expect(Team::sole()->getAttributes())->toBe($before)->and(DB::table('team_memberships')->count())->toBe(1)->and(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(1);
});

it('rejects a description without a team name and invalid lengths before installing schema', function (): void {
    foreach ([['name' => '', 'description' => 'No team name'], ['name' => str_repeat('x', 121), 'description' => ''], ['name' => 'Valid name', 'description' => str_repeat('x', 501)]] as $input) {
        config(['bootstrap.team' => $input]);
        $this->artisan('app:install')->assertFailed();
        expect(Schema::hasTable('migrations'))->toBeFalse()->and(Schema::hasTable('users'))->toBeFalse();
    }
});

it('never grants optional membership to an ineligible or non-initial account', function (): void {
    $this->artisan('app:install')->assertSuccessful();
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        expect(Schema::hasTable('team_memberships'))->toBeFalse();

        return;
    }
    $administrator = User::sole();
    $administrator->forceFill(['email_verified_at' => null])->save();
    $input = ['name' => 'Ineligible', 'description' => ''];
    expect(fn () => DB::transaction(fn () => app(BootstrapTeam::class)->create($administrator, $input)))->toThrow(RuntimeException::class);
    $other = User::factory()->create();
    expect(fn () => DB::transaction(fn () => app(BootstrapTeam::class)->create($other, $input)))->toThrow(RuntimeException::class);
    expect(Team::count())->toBe(0)->and(DB::table('team_memberships')->count())->toBe(0)->and(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(0);
});
