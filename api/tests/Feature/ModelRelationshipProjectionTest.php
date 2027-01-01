<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

it('projects an authorized access request page with a bounded number of label queries', function (): void {
    setForceMfaFixture(false);
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    $team = $teams ? Team::create(['name' => 'Synthetic admission team', 'active' => true]) : null;
    $role = $teams
        ? TeamRole::create(['team_id' => $team->id, 'name' => 'Synthetic team role', 'active' => true])
        : Role::create(['name' => 'Synthetic app role', 'guard_name' => 'web']);
    $manager = User::factory()->create();
    $manager->givePermissionTo([PortalSession::ENTRY_PERMISSION, ...($teams
        ? ['teams.view', 'teams.members.manage', 'teams.requests.manage']
        : ['users.view', 'users.assign', 'users.requests.manage'])]);
    $this->actingAs($manager, 'web')->withSession([
        'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($manager),
    ]);
    $path = $teams ? '/api/v1/teams/'.$team->id.'/access-requests' : '/api/v1/users/access-requests';
    $expected = [];

    $add = function () use ($teams, $team, $role, &$expected): void {
        $target = User::factory()->create();
        $id = (string) Str::uuid7();
        DB::table('access_requests')->insert([
            'id' => $id, 'user_id' => $target->id, 'scope' => $teams ? 'team' : 'app',
            'team_id' => $team?->id, 'team_role_id' => $teams ? $role->id : null,
            'app_role_id' => $teams ? null : $role->id, 'state' => 'approved',
            'version' => 2, 'request_reason' => 'Synthetic request', 'review_reason' => 'Synthetic review',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $expected[$id] = ['user_name' => $target->name, 'user_email' => $target->email];
    };

    $add();
    // Warm the identical endpoint to remove initial permission/cache setup from the comparison.
    $this->getJson($path)->assertOk()->assertJsonPath('total', 1);
    $measure = function () use ($path): array {
        DB::flushQueryLog();
        DB::enableQueryLog();
        try {
            $response = $this->getJson($path)->assertOk();
            $queries = DB::getQueryLog();

            return [$response, count($queries)];
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    };
    [$one, $oneCount] = $measure();
    expect($one->json('total'))->toBe(1);
    for ($i = 0; $i < 11; $i++) {
        $add();
    }
    [$many, $manyCount] = $measure();
    $many->assertJsonPath('total', 12)->assertJsonCount(12, 'data');
    foreach ($many->json('data') as $row) {
        expect($row['user_name'])->toBe($expected[$row['id']]['user_name'])
            ->and($row['user_email'])->toBe($expected[$row['id']]['user_email'])
            ->and($row['role_name'])->toBe($role->name)
            ->and($row['team_name'])->toBe($team?->name)
            ->and($row['review_reason'])->toBe('Synthetic review');
    }
    expect($manyCount)->toBeLessThanOrEqual($oneCount + 2);
});

it('preserves team role assignment identity relations on persisted composite-FK rows', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team-mode relation.');
    }
    $team = Team::create(['name' => 'Synthetic relation team', 'active' => true]);
    $other = Team::create(['name' => 'Synthetic other team', 'active' => true]);
    $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => User::factory()->create()->id]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Synthetic role']);
    $assignment = TeamRoleAssignment::create(['team_id' => $team->id, 'membership_id' => $member->id, 'team_role_id' => $role->id]);
    expect($role->team()->sole()->id)->toBe($team->id)
        ->and($member->roleAssignments()->sole()->id)->toBe($assignment->id)
        ->and($role->assignments()->sole()->id)->toBe($assignment->id)
        ->and($assignment->membership()->sole()->id)->toBe($member->id)
        ->and($assignment->teamRole()->sole()->id)->toBe($role->id)
        ->and($other->roles()->count())->toBe(0);
});
