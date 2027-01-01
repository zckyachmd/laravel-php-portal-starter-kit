<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Mail\MailDeliverySource;
use App\Jobs\SendTeamPasswordResetAssistance;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Notifications\AssistedResetPassword;
use App\Services\Access\PermissionCatalog;
use App\Services\Access\TeamResetAssistance;
use App\Services\Auth\PortalSession;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Settings\AccessSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

it('only queues ordinary reset mail for exact scoped administrator and rechecks authorization in the worker', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team-mode scenario.');
    }
    Queue::fake();
    Notification::fake();
    $team = Team::create(['name' => 'Operations', 'active' => true]);
    $actor = User::factory()->create();
    $target = User::factory()->create();
    $outsider = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    $actorMember = TeamMembership::create(['team_id' => $team->id, 'user_id' => $actor->id, 'active' => true, 'team_admin' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $target->id, 'active' => true, 'team_admin' => false]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Assistance', 'active' => true]);
    DB::table('team_role_permissions')->insert([
        ['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.view'],
        ['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.reset_email'],
    ]);
    $session = ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp];
    $this->withSession($session)->actingAs($actor, 'web');
    $path = '/api/v1/teams/'.$team->id.'/members/'.$target->id.'/reset-email';
    $this->postJson($path)->assertForbidden(); // Team Admin alone does not suffice.
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $actorMember->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    if (! array_key_exists('team.members.reset_email', PermissionCatalog::availableTeam())) {
        $this->withSession(['auth.password_confirmed_at' => null]);
        $this->postJson($path)->assertStatus(423);
        $this->withSession(['auth.password_confirmed_at' => now()->timestamp + 60]);
        $this->postJson($path)->assertStatus(423);
        $this->withSession(['auth.password_confirmed_at' => now()->timestamp - 300]);
        $this->postJson($path)->assertStatus(423);
        $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
        $this->postJson($path)->assertForbidden();
        $this->postJson($path)->assertForbidden(); // Denial must not consume fresh proof.
        Queue::assertNothingPushed();
        Notification::assertNothingSent();
        $policy = app(AccessSettings::class)->current();
        $actor->refresh();
        $target->refresh();
        $portal = app(PortalSession::class);
        $intent = app(MailDeliveryLedger::class)->queue(
            MailDeliverySource::AssistedReset,
            [['kind' => 'to', 'address' => $target->email]], (string) $team->id, (string) $target->id,
            sourceGeneration: $policy['recovery_epoch'],
        );
        (new SendTeamPasswordResetAssistance(
            (string) $team->id, (string) $actor->id, (string) $target->id,
            $portal->credentialFingerprint($actor), $portal->credentialFingerprint($target),
            $policy['recovery_epoch'], (int) $actor->access_revision, (int) $target->access_revision, $intent,
        ))->handle(app(TeamResetAssistance::class));
        Queue::assertNothingPushed();
        Notification::assertNothingSent();
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $target->email]);
        $this->assertDatabaseMissing('activity_log', ['log_name' => 'team', 'scope_team_id' => $team->id, 'event' => 'member.reset_email_queued']);
        $this->assertDatabaseMissing('activity_log', ['log_name' => 'team', 'scope_team_id' => $team->id, 'event' => 'member.reset_email_sent']);

        return;
    }
    $this->withSession(['auth.password_confirmed_at' => null]);
    $this->postJson($path)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp + 60]);
    $this->postJson($path)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp - 300]);
    $this->postJson($path)->assertStatus(423);
    $this->travel(61)->seconds(); // Isolate the next assertions from the route's six-per-minute budget.
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson('/api/v1/teams/'.$team->id.'/members/'.$outsider->id.'/reset-email')->assertNotFound();
    $this->postJson('/api/v1/teams/'.$team->id.'/members/'.$actor->id.'/reset-email')->assertForbidden();
    Queue::assertNothingPushed();
    Notification::assertNothingSent();
    $this->postJson($path)->assertNoContent(202);
    $this->postJson($path)->assertStatus(423);
    Queue::assertPushed(SendTeamPasswordResetAssistance::class, 1);
    $this->assertDatabaseMissing('password_reset_tokens', ['email' => $target->email]);
    Notification::assertNothingSent();
    $job = null;
    Queue::assertPushed(SendTeamPasswordResetAssistance::class, function ($queued) use (&$job): bool {
        $job = $queued;

        return true;
    });
    expect($job)->toBeInstanceOf(SendTeamPasswordResetAssistance::class);
    DB::table('team_role_assignments')->where('membership_id', $actorMember->id)->delete();
    $job->handle(app(TeamResetAssistance::class));
    Notification::assertNothingSent();
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $actorMember->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    User::query()->whereKey($actor->id)->increment('access_revision');
    $job->handle(app(TeamResetAssistance::class));
    Notification::assertNothingSent();
    $actor->refresh();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $this->postJson($path)->assertNoContent(202);
    $latest = Queue::pushed(SendTeamPasswordResetAssistance::class)->last();
    $latest->handle(app(TeamResetAssistance::class));
    Notification::assertSentTo($target, AssistedResetPassword::class);
    $this->assertDatabaseHas('password_reset_tokens', ['email' => $target->email]);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'team', 'scope_team_id' => $team->id, 'event' => 'member.reset_email_sent', 'target_ref' => (string) $target->id]);
    $this->assertDatabaseMissing('password_reset_tokens', ['email' => $actor->email]);
});
