<?php

use App\Enums\Exports\ExportFormat;
use App\Enums\Installation\TeamsMode;
use App\Jobs\SendPortalInvitation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Notifications\PortalInvitation;
use App\Notifications\QueuedVerifyEmail;
use App\Services\Access\InvitationService;
use App\Services\Auth\PortalSession;
use App\Services\Exports\ExportDocument;
use App\Support\Installation\ProductProfile;
use Illuminate\Contracts\Notifications\Dispatcher;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Queue\SyncQueue;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function invitationActor(array $permissions = []): User
{
    $user = User::factory()->create(['password' => Hash::make('synthetic-invite-password')]);
    $user->givePermissionTo([PortalSession::ENTRY_PERMISSION, ...$permissions]);

    return $user;
}

function invitationSession(User $user, bool $fresh = true): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user), 'auth.password_confirmed_at' => $fresh ? now()->timestamp : null];
}

function invitationRole(string $name, array $permissions, ?string $system = null): Role
{
    $role = Role::create(['name' => $name, 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($name), 'version' => 1, 'system_kind' => $system]);
    $role->syncPermissions($permissions);

    return $role;
}

function issueBody(User $recipient, Role|TeamRole $role, string $method = 'manual_code'): array
{
    return ['recipient_id' => (string) $recipient->id, 'role_id' => (string) $role->id, 'role_definition_version' => 1, 'delivery_method' => $method, 'expires_in_hours' => 72];
}

it('discloses a manual code once only to the authorized freshly confirmed issuer and grants only on exact registered recipient acceptance after ordinary sign-in', function (): void {
    $issuer = invitationActor(['users.view', 'users.invitations.manage']);
    $target = User::factory()->create(['password' => Hash::make('synthetic-invite-password')]);
    $wrong = User::factory()->create(['password' => Hash::make('synthetic-invite-password')]);
    $role = invitationRole('Entry fixture', [PortalSession::ENTRY_PERMISSION]);
    $protected = invitationRole('Protected fixture', [PortalSession::ENTRY_PERMISSION], 'super_admin');
    $base = '/api/v1/users/invitations';
    $this->getJson($base)->assertUnauthorized();
    $restricted = invitationActor(['users.view']);
    $this->actingAs($restricted, 'web')->withSession(invitationSession($restricted))->postJson($base, issueBody($target, $role))->assertForbidden();
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer, false));
    $this->getJson($base.'/recipients?search='.rawurlencode($target->email))->assertOk()->assertJsonPath('items.0.id', (string) $target->id);
    $this->getJson($base.'/recipients?search=not-a-match')->assertOk()->assertExactJson(['items' => []]);
    $this->getJson($base.'/roles?recipient_id='.$target->id)->assertOk()->assertJsonCount(1, 'items')->assertJsonPath('items.0.id', (string) $role->id);
    $this->postJson($base, issueBody($target, $role))->assertStatus(423);
    $this->withSession(invitationSession($issuer))->postJson($base, issueBody($target, $protected))->assertForbidden();
    $receipt = $this->postJson($base, issueBody($target, $role))->assertCreated()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('invitation.state', 'pending')->assertJsonPath('invitation.delivery_state', 'not_sent')->json();
    $code = $receipt['manual_code'];
    expect(preg_match('/\A[A-Za-z0-9_-]{43}\z/', $code))->toBe(1);
    expect(DB::table('invitations')->where('id', $receipt['invitation']['id'])->value('token_digest'))->toBe(hash('sha256', $code))->not->toBe($code);
    expect($target->fresh()->roles()->count())->toBe(0);
    $list = $this->getJson($base.'?state=pending&sort=recipient&direction=asc')->assertOk()->assertJsonCount(1, 'data')->json();
    expect(json_encode($list))->not->toContain($code, 'token_digest', 'manual_code');
    $this->withSession(invitationSession($issuer))->postJson($base, issueBody($target, $role))->assertConflict();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/invitations/prepare', ['code' => str_repeat('A', 43)])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertUnauthorized();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');
    expect(session('portal.invitation_claim'))->toBe(['id' => $receipt['invitation']['id'], 'generation' => 1]);
    $this->postJson('/api/v1/auth/login', ['identifier' => $wrong->email, 'password' => 'synthetic-invite-password'])->assertOk();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->postJson('/api/v1/auth/login', ['identifier' => $target->email, 'password' => 'synthetic-invite-password'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $review = $this->getJson('/api/v1/invitations/review')->assertOk()->json('invitation');
    expect(array_keys($review))->toBe(['id', 'scope', 'team_name', 'role_name', 'version', 'expires_at', 'kind']);
    $this->postJson('/api/v1/invitations/accept', ['version' => 2])->assertConflict();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    expect($target->fresh()->getAllPermissions()->pluck('name')->all())->toBe([PortalSession::ENTRY_PERMISSION]);
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->assertDatabaseHas('invitations', ['id' => $receipt['invitation']['id'], 'state' => 'accepted', 'version' => 2]);
    expect(json_encode(DB::table('activity_log')->whereIn('log_name', ['invitation', 'request', 'default_access'])->get()))->not->toContain($code);
});

it('rotates and revokes exact invitation versions, rejects expired and stale epoch codes, and declines without a grant', function (): void {
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'settings.access.view', 'settings.access.manage']);
    $recipient = User::factory()->create();
    $role = invitationRole('Entry fixture', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $first = $this->postJson($base, issueBody($recipient, $role))->assertCreated()->json();
    $id = $first['invitation']['id'];
    $this->withSession(invitationSession($issuer))->postJson($base.'/'.$id.'/rotate', ['version' => 2, 'expires_in_hours' => 24])->assertConflict();
    $second = $this->postJson($base.'/'.$id.'/rotate', ['version' => 1, 'expires_in_hours' => 24])->assertOk()->assertJsonPath('invitation.version', 2)->json();
    expect($second['manual_code'])->not->toBe($first['manual_code']);
    $this->withSession(invitationSession($issuer))->postJson($base.'/'.$id.'/revoke', ['version' => 2, 'reason' => 'Retire offer'])->assertOk()->assertJsonPath('invitation.state', 'revoked');
    $this->actingAs($recipient, 'web')->withSession(invitationSession($recipient));
    foreach ([$first['manual_code'], $second['manual_code']] as $code) {
        $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
        $this->getJson('/api/v1/invitations/review')->assertNotFound();
    }
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $old = $this->postJson($base, issueBody($recipient, $role))->assertCreated()->json();
    $flags = ['registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true];
    $this->withSession(invitationSession($issuer))->patchJson('/api/v1/settings/access-registration', [...$flags, 'invitation_enabled' => false, 'version' => 1])->assertOk();
    $this->getJson($base)->assertOk()->assertJsonPath('can_issue', false);
    $this->withSession(invitationSession($issuer))->patchJson('/api/v1/settings/access-registration', [...$flags, 'invitation_enabled' => true, 'version' => 2])->assertOk();
    $new = $this->withSession(invitationSession($issuer))->postJson($base, issueBody($recipient, $role))->assertCreated()->json();
    $this->getJson($base.'?state=invalidated')->assertOk()->assertJsonCount(1, 'data');
    $this->actingAs($recipient, 'web')->withSession(invitationSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $old['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $new['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk();
    $this->deleteJson('/api/v1/invitations/prepare')->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $new['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/decline', ['version' => 1])->assertNoContent();
    expect($recipient->fresh()->roles()->count())->toBe(0);
    $this->assertDatabaseHas('invitations', ['id' => $new['invitation']['id'], 'state' => 'declined']);
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $exp = $this->postJson($base, [...issueBody($recipient, $role), 'expires_in_hours' => 24])->assertCreated()->json();
    $this->travel(25)->hours();
    $this->actingAs($recipient, 'web')->withSession(invitationSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $exp['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    expect($recipient->fresh()->roles()->count())->toBe(0);
});

it('queues encrypted recipient-only email delivery, refuses logging transports, revalidates generation and never exposes the email code in the issuer receipt', function (): void {
    Queue::fake();
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage']);
    $recipient = User::factory()->create();
    $role = invitationRole('Entry fixture', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    config(['mail.default' => 'log']);
    $this->getJson($base)->assertOk()->assertJsonPath('email_available', false);
    $this->postJson($base, issueBody($recipient, $role, 'email_link'))->assertStatus(503);
    Queue::assertNothingPushed();
    config(['mail.default' => 'smtp', 'app.url' => 'http://localhost']);
    $first = $this->postJson($base, issueBody($recipient, $role, 'email_link'))->assertCreated()->assertJsonPath('manual_code', null)->assertJsonPath('invitation.delivery_state', 'queued')->json();
    $old = Queue::pushed(SendPortalInvitation::class)->last();
    expect($old)->toBeInstanceOf(ShouldBeEncrypted::class);
    $second = $this->withSession(invitationSession($issuer))->postJson($base.'/'.$first['invitation']['id'].'/rotate', ['version' => 1, 'expires_in_hours' => 72])->assertOk()->assertJsonPath('manual_code', null)->json();
    $latest = Queue::pushed(SendPortalInvitation::class)->last();
    $old->handle(app(InvitationService::class));
    Notification::assertNothingSent();
    $latest->handle(app(InvitationService::class));
    Notification::assertSentTo($recipient, PortalInvitation::class);
    Notification::assertNotSentTo($issuer, PortalInvitation::class);
    $notice = Notification::sent($recipient, PortalInvitation::class)->first();
    $mail = $notice->toMail($recipient);
    $url = $mail->actionUrl;
    expect($url)->toStartWith('http://localhost/invitation#code=');
    $code = substr($url, strpos($url, '#code=') + 6);
    expect(preg_match('/\A[A-Za-z0-9_-]{43}\z/', $code))->toBe(1);
    $queue = new class extends SyncQueue
    {
        public function encryptedPayload(object $job): string
        {
            return $this->createPayload($job, 'default');
        }
    };
    $queue->setContainer(app());
    expect(str_contains($queue->encryptedPayload($latest), $code))->toBeFalse();
    expect(DB::table('invitations')->where('id', $second['invitation']['id'])->value('token_digest'))->toBe(hash('sha256', $code));
    expect(json_encode($this->getJson($base)->assertOk()->assertJsonPath('data.0.delivery_state', 'sent')->json()))->not->toContain($code);
    $latest->handle(app(InvitationService::class));
    Notification::assertCount(1);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'invitation', 'target_ref' => $second['invitation']['id'], 'event' => 'delivery_sent', 'causer_id' => null]);
});

it('supersedes only equivalent direct app assignments in the shared canonical transaction', function (): void {
    $issuer = invitationActor(['users.view', 'users.assign', 'users.invitations.manage', 'modules.view']);
    $target = User::factory()->create();
    $offer = invitationRole('Entry fixture', [PortalSession::ENTRY_PERMISSION]);
    $different = invitationRole('Different fixture', ['modules.view']);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $receipt = $this->postJson($base, issueBody($target, $offer))->assertCreated()->json();
    $this->withSession(invitationSession($issuer))->patchJson('/api/v1/users/'.$target->id.'/app-roles', ['version' => 1, 'role_ids' => [(string) $different->id]])->assertOk();
    $this->getJson($base)->assertOk()->assertJsonPath('data.0.state', 'pending');
    $this->withSession(invitationSession($issuer))->patchJson('/api/v1/users/'.$target->id.'/app-roles', ['version' => 2, 'role_ids' => [(string) $different->id, (string) $offer->id]])->assertOk();
    $this->getJson($base)->assertOk()->assertJsonPath('data.0.state', 'superseded');
    $this->assertDatabaseHas('activity_log', ['log_name' => 'invitation', 'target_ref' => $receipt['invitation']['id'], 'event' => 'superseded']);
});

it('allows exact team invitations to eligible registered recipients and admits a Team-only account without granting global permissions', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->getJson('/api/v1/teams/'.Str::uuid7().'/invitations')->assertUnauthorized();

        return;
    }
    $admin = invitationActor();
    $target = invitationActor();
    $noEntry = User::factory()->create();
    $noCredential = User::factory()->create();
    DB::table('users')->where('id', $noCredential->id)->update(['password' => '']);
    $team = Team::create(['name' => 'Synthetic Operations', 'active' => true]);
    $other = Team::create(['name' => 'Synthetic Private', 'active' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $admin->id, 'active' => true, 'team_admin' => true]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Reader', 'active' => true])->refresh();
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.view']);
    $otherRole = TeamRole::create(['team_id' => $other->id, 'name' => 'Other', 'active' => true])->refresh();
    $base = '/api/v1/teams/'.$team->id.'/invitations';
    $this->actingAs($admin, 'web')->withSession(invitationSession($admin));
    $this->getJson('/api/v1/teams/'.$other->id.'/invitations')->assertNotFound();
    $this->getJson($base.'/recipients?search='.rawurlencode($target->email))->assertOk()->assertJsonPath('items.0.id', (string) $target->id);
    $this->getJson($base.'/recipients?search='.rawurlencode($target->username))->assertOk()->assertExactJson(['items' => []]);
    $this->postJson($base, issueBody($noCredential, $role))->assertConflict();
    $restricted = $this->postJson($base, issueBody($noEntry, $role))->assertCreated()->json();
    expect($noEntry->fresh()->roles()->count())->toBe(0);
    $this->withSession(invitationSession($admin))->postJson($base, issueBody($target, $otherRole))->assertUnprocessable();
    $receipt = $this->postJson($base, issueBody($target, $role))->assertCreated()->json();
    $this->actingAs($target, 'web')->withSession(invitationSession($target));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk()->assertJsonPath('invitation.scope', 'team');
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->assertDatabaseHas('team_memberships', ['team_id' => $team->id, 'user_id' => $target->id, 'active' => true, 'team_admin' => false]);
    expect($target->fresh()->getAllPermissions()->pluck('name')->all())->toBe([PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($noEntry, 'web')->withSession(invitationSession($noEntry));
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $this->postJson('/api/v1/invitations/prepare', ['code' => $restricted['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk()->assertJsonPath('invitation.scope', 'team');
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'team_workspace')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/workspace')->assertOk()->assertJsonCount(1, 'teams')->assertJsonPath('teams.0.id', $team->id);
    $this->getJson('/api/v1/workspace/'.$other->id)->assertNotFound();
    $this->getJson('/api/v1/access')->assertForbidden();
    expect($noEntry->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
});

it('rejects stale delegated offers and re-evaluates a new targeted MFA requirement after valid acceptance', function (): void {
    $issuer = invitationActor(['users.view', 'users.invitations.manage']);
    $target = User::factory()->create();
    $role = invitationRole('Entry guarded by MFA', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $old = $this->postJson($base, issueBody($target, $role))->assertCreated()->json();
    DB::table('roles')->whereNotNull('name_key')->where('id', $role->id)->increment('definition_version');
    $this->getJson($base)->assertOk()->assertJsonPath('data.0.can_rotate', false)->assertJsonPath('data.0.can_revoke', true);
    $this->actingAs($target, 'web')->withSession(invitationSession($target));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $old['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    expect($target->fresh()->roles()->count())->toBe(0);
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $this->postJson($base.'/'.$old['invitation']['id'].'/revoke', ['version' => 1, 'reason' => 'Old role'])->assertOk();
    $offer = $this->withSession(invitationSession($issuer))->postJson($base, [...issueBody($target, $role), 'role_definition_version' => 2])->assertCreated()->json();
    DB::table('mfa_rules')->insert(['id' => (string) Str::uuid7(), 'kind' => 'app_role', 'target_key' => 'app_role:'.$role->id, 'app_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    $this->actingAs($target, 'web')->withSession(invitationSession($target));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offer['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'mfa_enrollment_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
});

it('never delivers an email after issuer authority or policy epoch is invalidated even when restored later', function (): void {
    Queue::fake();
    Notification::fake();
    config(['mail.default' => 'smtp']);
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'settings.access.view', 'settings.access.manage']);
    $target = User::factory()->create();
    $role = invitationRole('Entry fixture', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $first = $this->postJson($base, issueBody($target, $role, 'email_link'))->assertCreated()->json('invitation');
    $job = Queue::pushed(SendPortalInvitation::class)->last();
    $issuer->revokePermissionTo('users.invitations.manage');
    $job->handle(app(InvitationService::class));
    Notification::assertNothingSent();
    $this->assertDatabaseHas('invitations', ['id' => $first['id'], 'delivery_state' => 'failed']);
    $issuer->givePermissionTo('users.invitations.manage');
    $job->handle(app(InvitationService::class));
    Notification::assertNothingSent();
    $this->withSession(invitationSession($issuer))->postJson($base.'/'.$first['id'].'/revoke', ['version' => 2, 'reason' => 'Retire failed delivery'])->assertOk();
    $this->withSession(invitationSession($issuer))->postJson($base, issueBody($target, $role, 'email_link'))->assertCreated();
    $stale = Queue::pushed(SendPortalInvitation::class)->last();
    $flags = ['registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true];
    $this->withSession(invitationSession($issuer))->patchJson('/api/v1/settings/access-registration', [...$flags, 'invitation_enabled' => false, 'version' => 1])->assertOk();
    $this->withSession(invitationSession($issuer))->patchJson('/api/v1/settings/access-registration', [...$flags, 'invitation_enabled' => true, 'version' => 2])->assertOk();
    $stale->handle(app(InvitationService::class));
    Notification::assertNothingSent();
    $this->getJson($base.'?state=invalidated')->assertOk()->assertJsonCount(1, 'data');
});

it('keeps independent same-role offers usable across grants but invalidates any intervening definition edit and archive restoration', function (): void {
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'roles.view', 'roles.manage', 'modules.view']);
    $role = invitationRole('Shared entry', [PortalSession::ENTRY_PERMISSION]);
    $first = User::factory()->create();
    $second = User::factory()->create();
    $decline = User::factory()->create();
    $stale = User::factory()->create();
    $base = '/api/v1/users/invitations';
    $offers = [];
    foreach ([$first, $second, $decline, $stale] as $target) {
        $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
        $this->getJson($base.'/roles?recipient_id='.$target->id)->assertOk()->assertJsonPath('items.0.definition_version', 1);
        $offers[$target->id] = $this->postJson($base, issueBody($target, $role))->assertCreated()->json();
    }
    foreach ([$first, $second, $decline] as $target) {
        $this->actingAs($target, 'web')->withSession(invitationSession($target));
        $this->postJson('/api/v1/invitations/prepare', ['code' => $offers[$target->id]['manual_code']])->assertNoContent();
        $this->getJson('/api/v1/invitations/review')->assertOk();
        $this->postJson('/api/v1/invitations/'.($target->is($decline) ? 'decline' : 'accept'), ['version' => 1])->assertNoContent();
    }
    expect($first->fresh()->hasRole($role))->toBeTrue()->and($second->fresh()->hasRole($role))->toBeTrue()->and($decline->fresh()->hasRole($role))->toBeFalse();
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 3, 'definition_version' => 1]);
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $this->patchJson('/api/v1/roles/'.$role->id, ['version' => 3, 'name' => 'Shared entry', 'description' => null, 'permissions' => [PortalSession::ENTRY_PERMISSION, 'modules.view']])->assertOk()->assertJsonPath('version', 4);
    $this->withSession(invitationSession($issuer))->patchJson('/api/v1/roles/'.$role->id, ['version' => 4, 'name' => 'Shared entry', 'description' => null, 'permissions' => [PortalSession::ENTRY_PERMISSION]])->assertOk()->assertJsonPath('version', 5);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 5, 'definition_version' => 3]);
    $this->actingAs($stale, 'web')->withSession(invitationSession($stale));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offers[$stale->id]['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $this->postJson($base.'/'.$offers[$stale->id]['invitation']['id'].'/revoke', ['version' => 1, 'reason' => 'Retire outdated offer'])->assertOk();
    $replacement = $this->withSession(invitationSession($issuer))->postJson($base, [...issueBody($stale, $role), 'role_definition_version' => 3])->assertCreated()->json();
    $this->withSession(invitationSession($issuer))->postJson('/api/v1/roles/'.$role->id.'/archive', ['version' => 5])->assertOk()->assertJsonPath('version', 6);
    $this->withSession(invitationSession($issuer))->postJson('/api/v1/roles/'.$role->id.'/restore', ['version' => 6])->assertOk()->assertJsonPath('version', 7);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 7, 'definition_version' => 5]);
    $this->actingAs($stale, 'web')->withSession(invitationSession($stale));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $replacement['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    expect($stale->fresh()->hasRole($role))->toBeFalse();
});

it('claims one bounded email attempt without holding the access mutation transaction across transport and ignores a concurrent revoke', function (): void {
    Queue::fake();
    config(['mail.default' => 'smtp']);
    $issuer = invitationActor(['users.view', 'users.invitations.manage']);
    $target = User::factory()->create();
    $role = invitationRole('Entry fixture', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $row = $this->postJson($base, issueBody($target, $role, 'email_link'))->assertCreated()->json('invitation');
    $job = Queue::pushed(SendPortalInvitation::class)->last();
    $baseline = DB::transactionLevel();
    $transport = Mockery::mock(Dispatcher::class);
    $transport->shouldReceive('sendNow')->once()->andReturnUsing(function ($recipient) use ($baseline, $target, $issuer, $base, $row): void {
        expect(DB::transactionLevel())->toBe($baseline)->and($recipient->is($target))->toBeTrue();
        $this->assertDatabaseHas('invitations', ['id' => $row['id'], 'delivery_state' => 'queued', 'delivery_attempts' => 1, 'version' => 2]);
        $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer))->postJson($base.'/'.$row['id'].'/revoke', ['version' => 2, 'reason' => 'Revoke in-flight offer'])->assertOk();
    });
    app()->instance(Dispatcher::class, $transport);
    $job->handle(app(InvitationService::class));
    $job->handle(app(InvitationService::class));
    $this->assertDatabaseHas('invitations', ['id' => $row['id'], 'state' => 'revoked', 'delivery_state' => 'queued', 'delivery_attempts' => 1, 'sent_at' => null]);
    $this->assertDatabaseMissing('activity_log', ['log_name' => 'invitation', 'target_ref' => $row['id'], 'event' => 'delivery_sent']);
    expect($target->fresh()->roles()->count())->toBe(0);
});

it('does not retry an ambiguous SMTP timeout or report delivery success and gates unbounded transport configuration', function (): void {
    Queue::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage']);
    $target = User::factory()->create();
    $role = invitationRole('Entry fixture', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    config(['mail.default' => 'smtp', 'mail.mailers.smtp.timeout' => 0]);
    $this->getJson($base)->assertOk()->assertJsonPath('email_available', false);
    config(['mail.mailers.smtp.timeout' => 10]);
    $row = $this->postJson($base, issueBody($target, $role, 'email_link'))->assertCreated()->json('invitation');
    $job = Queue::pushed(SendPortalInvitation::class)->last();
    expect($job->tries)->toBe(1)->and($job->timeout)->toBe(30)->and($job->failOnTimeout)->toBeTrue();
    $transport = Mockery::mock(Dispatcher::class);
    $transport->shouldReceive('sendNow')->once()->andThrow(new RuntimeException('synthetic ambiguous timeout'));
    app()->instance(Dispatcher::class, $transport);
    $job->handle(app(InvitationService::class));
    $job->handle(app(InvitationService::class));
    $job->failed();
    $this->assertDatabaseHas('invitations', ['id' => $row['id'], 'delivery_state' => 'failed', 'delivery_attempts' => 1, 'sent_at' => null]);
    $this->assertDatabaseMissing('activity_log', ['log_name' => 'invitation', 'target_ref' => $row['id'], 'event' => 'delivery_sent']);
    expect(json_encode(DB::table('activity_log')->whereIn('log_name', ['invitation', 'request', 'default_access'])->get()))->not->toContain('synthetic ambiguous timeout');
});

it('scopes Team-only invitation issuance to the server workspace, uses fresh proof and preserves original issuer authority across rotation and recipient MFA', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $actor = invitationActor();
        $this->actingAs($actor, 'web')->withSession(invitationSession($actor));
        $this->getJson('/api/v1/workspace/'.Str::uuid7().'/invitations')->assertNotFound();

        return;
    }
    $issuer = User::factory()->create();
    $dual = invitationActor(['teams.view', 'teams.invitations.manage']);
    $target = User::factory()->create();
    $stale = User::factory()->create();
    $expired = User::factory()->create();
    $team = Team::create(['name' => 'Scoped invitation team', 'active' => true]);
    $other = Team::create(['name' => 'Unrelated invitation team', 'active' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $issuer->id, 'active' => true, 'team_admin' => true]);
    $dualMember = TeamMembership::create(['team_id' => $team->id, 'user_id' => $dual->id, 'active' => true, 'team_admin' => true]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Reader', 'active' => true])->refresh();
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.view']);
    $outside = TeamRole::create(['team_id' => $other->id, 'name' => 'Private role', 'active' => true])->refresh();
    $base = '/api/v1/workspace/'.$team->id.'/invitations';
    $console = '/api/v1/teams/'.$team->id.'/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer, false));
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'team_workspace')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/workspace/'.$team->id)->assertOk()->assertJsonPath('capabilities.manage_invitations', true);
    $this->getJson($console)->assertForbidden();
    $this->getJson('/api/v1/workspace/'.$other->id.'/invitations')->assertNotFound();
    $this->getJson($base.'/recipients?search='.rawurlencode($target->username))->assertOk()->assertExactJson(['items' => []]);
    $this->getJson($base.'/recipients?search='.rawurlencode($target->email))->assertOk()->assertJsonPath('items.0.id', (string) $target->id);
    $this->postJson($base, issueBody($target, $role))->assertStatus(423);
    $this->withSession(invitationSession($issuer))->postJson($base, issueBody($target, $outside))->assertUnprocessable();
    $offer = $this->postJson($base, issueBody($target, $role))->assertCreated()->assertHeader('Cache-Control', 'no-store, private')->json();
    $this->assertDatabaseHas('invitations', ['id' => $offer['invitation']['id'], 'issuer_workspace' => true]);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'invitation', 'target_ref' => $offer['invitation']['id'], 'event' => 'issued_workspace', 'causer_id' => $issuer->id]);
    DB::table('mfa_rules')->insert(['id' => (string) Str::uuid7(), 'kind' => 'team_role', 'target_key' => 'team_role:'.$team->id.':'.$role->id, 'team_id' => $team->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    $this->actingAs($target, 'web')->withSession(invitationSession($target));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offer['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/workspace/'.$team->id)->assertForbidden();
    expect($target->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
    $this->actingAs($dual, 'web')->withSession(invitationSession($dual));
    $original = $this->postJson($base, issueBody($stale, $role))->assertCreated()->json();
    $dualMember->update(['team_admin' => false, 'active' => false]); // Synthetic authority loss; global capability remains.
    $this->actingAs($stale, 'web')->withSession(invitationSession($stale));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $original['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->actingAs($dual, 'web')->withSession(invitationSession($dual));
    $rotated = $this->postJson($console.'/'.$original['invitation']['id'].'/rotate', ['version' => 1, 'expires_in_hours' => 24])->assertOk()->json();
    $this->assertDatabaseHas('invitations', ['id' => $original['invitation']['id'], 'issuer_workspace' => false, 'generation' => 2]);
    $this->actingAs($stale, 'web')->withSession(invitationSession($stale));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $original['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $rotated['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk();
    $this->postJson('/api/v1/invitations/decline', ['version' => 2])->assertNoContent();
    expect($stale->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $expiredOffer = $this->postJson($base, issueBody($expired, $role))->assertCreated()->json();
    DB::table('invitations')->where('id', $expiredOffer['invitation']['id'])->update(['expires_at' => now()->subSecond()]);
    $this->actingAs($expired, 'web')->withSession(invitationSession($expired));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $expiredOffer['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    expect($expired->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
});

it('keeps queued workspace email delivery bound to the original scoped authority rather than substituting the issuer global grants', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team Workspace required.');
    }
    Queue::fake();
    Notification::fake();
    config(['mail.default' => 'smtp']);
    $issuer = invitationActor(['teams.view', 'teams.invitations.manage']);
    $target = User::factory()->create();
    $other = User::factory()->create();
    $team = Team::create(['name' => 'Scoped email fixture', 'active' => true]);
    $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => $issuer->id, 'active' => true, 'team_admin' => true]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Reader', 'active' => true])->refresh();
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.view']);
    $base = '/api/v1/workspace/'.$team->id.'/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $sent = $this->postJson($base, issueBody($target, $role, 'email_link'))->assertCreated()->assertJsonPath('manual_code', null)->json('invitation');
    Queue::pushed(SendPortalInvitation::class)->last()->handle(app(InvitationService::class));
    Notification::assertSentTo($target, PortalInvitation::class);
    $this->assertDatabaseHas('invitations', ['id' => $sent['id'], 'delivery_state' => 'sent', 'issuer_workspace' => true]);
    $pending = $this->withSession(invitationSession($issuer))->postJson($base, issueBody($other, $role, 'email_link'))->assertCreated()->assertJsonPath('manual_code', null)->json('invitation');
    $job = Queue::pushed(SendPortalInvitation::class)->last();
    $member->update(['active' => false, 'team_admin' => false]); // Synthetic loss of this exact scoped authority.
    $job->handle(app(InvitationService::class));
    Notification::assertNotSentTo($other, PortalInvitation::class);
    $this->assertDatabaseHas('invitations', ['id' => $pending['id'], 'delivery_state' => 'failed', 'issuer_workspace' => true]);
    $member->update(['active' => true, 'team_admin' => true]);
    $job->handle(app(InvitationService::class));
    Notification::assertNotSentTo($other, PortalInvitation::class);
    expect($target->fresh()->roles()->count())->toBe(0)->and($other->fresh()->roles()->count())->toBe(0);
});

function newInvitationBody(string $email, Role|TeamRole $role, string $method = 'manual_code'): array
{
    return ['recipient_kind' => 'new_account', 'recipient_email' => $email, 'role_id' => (string) $role->id, 'role_definition_version' => 1, 'delivery_method' => $method, 'expires_in_hours' => 72];
}

function invitedSignup(string $email): array
{
    return ['name' => 'Synthetic Invitee', 'email' => $email, 'password' => 'synthetic-invite-password', 'password_confirmation' => 'synthetic-invite-password'];
}

it('provisions a new account from an exact unbound invitation with registration off, verifies identity and grants only on explicit acceptance', function (): void {
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision']);
    $limited = invitationActor(['users.view', 'users.invitations.manage']);
    $role = invitationRole('Onboarding role', [PortalSession::ENTRY_PERMISSION]);
    $email = 'new-invite@example.test';
    $base = '/api/v1/users/invitations';
    setRuntimeAuthFixture(['registration_enabled' => false]);
    $this->actingAs($limited, 'web')->withSession(invitationSession($limited))->getJson($base)->assertJsonPath('can_issue_new_account', false);
    $this->getJson($base.'/roles?recipient_kind=new_account&recipient_email='.rawurlencode($email))->assertForbidden();
    $this->postJson($base, newInvitationBody($email, $role))->assertForbidden();
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer))->getJson($base)->assertJsonPath('can_issue_new_account', true);
    $this->getJson($base.'/roles?recipient_kind=new_account&recipient_email='.rawurlencode($email))->assertOk()->assertJsonPath('items.0.id', (string) $role->id);
    $this->postJson($base, [...newInvitationBody($email, $role), 'recipient_id' => (string) $issuer->id])->assertUnprocessable();
    $this->postJson($base, newInvitationBody($email, $role))->assertCreated()->assertJsonPath('invitation.recipient_kind', 'new_account')->assertJsonPath('invitation.recipient_id', null)->assertJsonPath('invitation.recipient_name', null);
    expect(User::where('email', $email)->exists())->toBeFalse();
    $this->withSession(invitationSession($issuer))->postJson($base, newInvitationBody(strtoupper($email), $role))->assertConflict();
    $list = $this->getJson($base.'?search=new-invite&sort=recipient&direction=asc')->assertOk()->assertJsonCount(1, 'data')->json('data.0');
    $this->withSession(invitationSession($issuer))->postJson($base.'/'.$list['id'].'/rotate', ['version' => $list['version'], 'expires_in_hours' => 72])->assertOk();
    // Obtain a fresh one-display code exclusively from the authorized rotation response.
    $version = $list['version'] + 1;
    $receipt = $this->withSession(invitationSession($issuer))->postJson($base.'/'.$list['id'].'/rotate', ['version' => $version, 'expires_in_hours' => 72])->assertOk()->json();
    expect($receipt['invitation']['recipient_email'])->toBe($email);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/register', invitedSignup($email))->assertForbidden();
    $this->postJson('/api/v1/invitations/prepare', ['code' => str_repeat('B', 43)])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup($email))->assertNotFound();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup('other-address@example.test'))->assertNotFound();
    $this->postJson('/api/v1/invitations/register', [...invitedSignup($email), 'username' => 'explicit'])->assertUnprocessable();
    $this->postJson('/api/v1/invitations/register', invitedSignup(strtoupper($email)))->assertCreated()->assertHeader('Cache-Control', 'no-store, private');
    $target = User::where('email', $email)->firstOrFail();
    expect($target->hasVerifiedEmail())->toBeFalse();
    expect($target->roles()->count())->toBe(0);
    expect($target->getAllPermissions())->toHaveCount(0);
    expect($target->username)->toMatch('/\\Auser-[a-z0-9]{24}\\z/');
    Notification::assertSentTo($target, QueuedVerifyEmail::class);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'verification_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/invitations/review')->assertForbidden();
    $this->postJson('/api/v1/invitations/accept', ['version' => $version + 2])->assertForbidden();
    $this->assertDatabaseHas('invitations', ['id' => $list['id'], 'recipient_user_id' => $target->id, 'recipient_kind' => 'new_account', 'state' => 'pending', 'version' => $version + 2]);
    $this->get(URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $target->id, 'hash' => sha1($target->email)], absolute: false))->assertRedirect();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $review = $this->getJson('/api/v1/invitations/review')->assertOk()->json('invitation');
    $this->postJson('/api/v1/invitations/accept', ['version' => $review['version'] - 1])->assertConflict();
    $this->postJson('/api/v1/invitations/accept', ['version' => $review['version']])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    expect($target->fresh()->getAllPermissions()->pluck('name')->all())->toBe([PortalSession::ENTRY_PERMISSION]);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup($email))->assertNotFound();
    expect(User::where('email', $email)->count())->toBe(1);
});

it('invalidates unbound invitations on revoked permission, changed role, expiry, disable epoch and identity races', function (): void {
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision']);
    $role = invitationRole('Onboarding role', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $offers = [];
    foreach (['revoked', 'changed', 'expired', 'disabled', 'race', 'permission'] as $key) {
        $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
        $offers[$key] = $this->postJson($base, newInvitationBody($key.'@example.test', $role))->assertCreated()->json();
    }
    $this->withSession(invitationSession($issuer))->postJson($base.'/'.$offers['revoked']['invitation']['id'].'/revoke', ['version' => 1, 'reason' => 'Retire fixture'])->assertOk();
    DB::table('invitations')->where('id', $offers['expired']['invitation']['id'])->update(['expires_at' => now()->subSecond()]);
    User::factory()->create(['email' => 'race@example.test']);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    foreach (['revoked', 'expired', 'race'] as $key) {
        $this->postJson('/api/v1/invitations/prepare', ['code' => $offers[$key]['manual_code']])->assertNoContent();
        $this->postJson('/api/v1/invitations/register', invitedSignup($key.'@example.test'))->assertNotFound();
    }
    DB::table('roles')->whereNotNull('name_key')->where('id', $role->id)->increment('definition_version');
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offers['changed']['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup('changed@example.test'))->assertNotFound();
    DB::table('roles')->whereNotNull('name_key')->where('id', $role->id)->decrement('definition_version');
    $issuer->revokePermissionTo('users.invitations.provision');
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offers['permission']['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup('permission@example.test'))->assertNotFound();
    $issuer->givePermissionTo('users.invitations.provision');
    setRuntimeAuthFixture(['invitation_enabled' => false, 'invitation_epoch' => 2]);
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offers['disabled']['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup('disabled@example.test'))->assertNotFound();
    setRuntimeAuthFixture(['invitation_enabled' => true, 'invitation_epoch' => 3]);
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offers['disabled']['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup('disabled@example.test'))->assertNotFound();
    expect(User::whereIn('email', ['revoked@example.test', 'changed@example.test', 'expired@example.test', 'disabled@example.test', 'permission@example.test'])->count())->toBe(0);
});

it('sends new-account email only to its immutable destination with encrypted queue and no account creation', function (): void {
    Queue::fake();
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision']);
    $role = invitationRole('Onboarding role', [PortalSession::ENTRY_PERMISSION]);
    config(['mail.default' => 'smtp', 'app.url' => 'http://localhost']);
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $receipt = $this->postJson('/api/v1/users/invitations', newInvitationBody('new-email@example.test', $role, 'email_link'))->assertCreated()->assertJsonPath('manual_code', null)->assertJsonPath('invitation.recipient_id', null)->json();
    $job = Queue::pushed(SendPortalInvitation::class)->last();
    expect($job)->toBeInstanceOf(ShouldBeEncrypted::class);
    $job->handle(app(InvitationService::class));
    Notification::assertSentOnDemand(PortalInvitation::class, function ($notification, $channels, $recipient) use ($receipt): bool {
        expect($recipient->routes['mail'])->toBe('new-email@example.test');
        $url = $notification->toMail($recipient)->actionUrl;
        expect($url)->toStartWith('http://localhost/invitation#code=');
        $code = substr($url, strpos($url, '#code=') + 6);
        expect(DB::table('invitations')->where('id', $receipt['invitation']['id'])->value('token_digest'))->toBe(hash('sha256', $code));

        return true;
    });
    $job->handle(app(InvitationService::class));
    Notification::assertCount(1);
    $this->assertDatabaseHas('invitations', ['id' => $receipt['invitation']['id'], 'delivery_state' => 'sent', 'recipient_user_id' => null]);
    expect(User::where('email', 'new-email@example.test')->exists())->toBeFalse();
});

it('restricts new-account Team issuance to application provisioners and grants only the exact Team workspace after verified acceptance', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team provisioning is not installed.');
    }
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision', 'teams.view', 'teams.invitations.manage']);
    $teamAdmin = invitationActor();
    $team = Team::create(['name' => 'Synthetic Team', 'active' => true]);
    $other = Team::create(['name' => 'Synthetic Other Team', 'active' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $teamAdmin->id, 'active' => true, 'team_admin' => true]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Reader', 'active' => true])->refresh();
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.view']);
    $otherRole = TeamRole::create(['team_id' => $other->id, 'name' => 'Other reader', 'active' => true])->refresh();
    $email = 'team-new@example.test';
    $base = '/api/v1/teams/'.$team->id.'/invitations';
    $workspace = '/api/v1/workspace/'.$team->id.'/invitations';
    $this->actingAs($teamAdmin, 'web')->withSession(invitationSession($teamAdmin));
    $this->getJson($base)->assertOk()->assertJsonPath('can_issue_new_account', false);
    $this->postJson($base, newInvitationBody($email, $role))->assertForbidden();
    $this->getJson($workspace)->assertOk()->assertJsonPath('can_issue_new_account', false);
    $this->postJson($workspace, newInvitationBody($email, $role))->assertForbidden();
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $this->getJson($base)->assertOk()->assertJsonPath('can_issue_new_account', true);
    $this->getJson($base.'/roles?recipient_kind=new_account&recipient_email='.rawurlencode($email))->assertOk()->assertJsonPath('items.0.id', (string) $role->id);
    $this->postJson($base, newInvitationBody($email, $otherRole))->assertUnprocessable();
    $receipt = $this->postJson($base, newInvitationBody($email, $role))->assertCreated()->json();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup($email))->assertCreated();
    $target = User::where('email', $email)->firstOrFail();
    expect($target->fresh()->getAllPermissions())->toHaveCount(0);
    expect(TeamMembership::where('user_id', $target->id)->count())->toBe(0);
    $this->get(URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $target->id, 'hash' => sha1($target->email)], absolute: false))->assertRedirect();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $this->getJson('/api/v1/invitations/review')->assertOk()->assertJsonPath('invitation.scope', 'team')->assertJsonPath('invitation.team_name', $team->name);
    $this->postJson('/api/v1/invitations/accept', ['version' => 2])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'team_workspace')->assertJsonPath('capabilities', []);
    $this->assertDatabaseHas('team_memberships', ['team_id' => $team->id, 'user_id' => $target->id, 'team_admin' => false, 'active' => true]);
    $this->getJson('/api/v1/workspace')->assertOk()->assertJsonCount(1, 'teams')->assertJsonPath('teams.0.id', (string) $team->id);
    $this->getJson('/api/v1/workspace/'.$other->id)->assertNotFound();
    $this->getJson('/api/v1/access')->assertForbidden();
});

it('leaves registered-recipient claims incapable of new signup and rejects a bound new account after issuer permission removal', function (): void {
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision']);
    $existing = User::factory()->create();
    $role = invitationRole('Onboarding role', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $registered = $this->postJson($base, issueBody($existing, $role))->assertCreated()->json();
    $new = $this->withSession(invitationSession($issuer))->postJson($base, newInvitationBody('bound@example.test', $role))->assertCreated()->json();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $registered['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup('unused@example.test'))->assertNotFound();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $new['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', invitedSignup('bound@example.test'))->assertCreated();
    $target = User::where('email', 'bound@example.test')->firstOrFail();
    $this->get(URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $target->id, 'hash' => sha1($target->email)], absolute: false))->assertRedirect();
    $issuer->revokePermissionTo('users.invitations.provision');
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/accept', ['version' => 2])->assertNotFound();
    expect($target->fresh()->getAllPermissions())->toHaveCount(0);
    expect(User::where('email', 'unused@example.test')->exists())->toBeFalse();
});

it('permits late binding only for the exact independently registered verified identity and binds on the explicit decision, never review', function (): void {
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision']);
    $role = invitationRole('Late onboarding role', [PortalSession::ENTRY_PERMISSION]);
    $email = 'late@example.test';
    $base = '/api/v1/users/invitations';
    $offer = $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer))->postJson($base, newInvitationBody($email, $role))->assertCreated()->json();
    $wrong = User::factory()->create();
    $this->actingAs($wrong, 'web')->withSession(invitationSession($wrong));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offer['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/register', invitedSignup($email))->assertCreated();
    $target = User::where('email', $email)->firstOrFail();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offer['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertForbidden();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertForbidden();
    $this->assertDatabaseHas('invitations', ['id' => $offer['invitation']['id'], 'recipient_user_id' => null, 'state' => 'pending']);
    $this->get(URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $target->id, 'hash' => sha1($target->email)], absolute: false))->assertRedirect();
    $this->getJson('/api/v1/invitations/review')->assertOk()->assertJsonPath('invitation.version', 1);
    $this->assertDatabaseHas('invitations', ['id' => $offer['invitation']['id'], 'recipient_user_id' => null, 'state' => 'pending']);
    expect($target->fresh()->getAllPermissions())->toHaveCount(0);
    $this->postJson('/api/v1/invitations/accept', ['version' => 2])->assertConflict();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->assertDatabaseHas('invitations', ['id' => $offer['invitation']['id'], 'recipient_user_id' => $target->id, 'state' => 'accepted', 'version' => 2]);
    expect($target->fresh()->getAllPermissions()->pluck('name')->all())->toBe([PortalSession::ENTRY_PERMISSION]);
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offer['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/accept', ['version' => 2])->assertNotFound();
});

it('does not bind an unbound invitation when two legacy addresses normalize to the same email', function (): void {
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision']);
    $role = invitationRole('Ambiguous onboarding role', [PortalSession::ENTRY_PERMISSION]);
    $email = 'ambiguous@example.test';
    $offer = $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer))->postJson('/api/v1/users/invitations', newInvitationBody($email, $role))->assertCreated()->json();
    $target = User::factory()->create(['email' => $email]);
    User::factory()->create(['email' => strtoupper($email)]);
    $this->actingAs($target, 'web')->withSession(invitationSession($target));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $offer['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->assertDatabaseHas('invitations', ['id' => $offer['invitation']['id'], 'recipient_user_id' => null, 'state' => 'pending']);
    expect($target->fresh()->getAllPermissions())->toHaveCount(0);
});

it('preserves the same nonsensitive email verification continuation for valid or invalid prepared intents and clears it explicitly', function (): void {
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.invitations.provision']);
    $role = invitationRole('Continuation role', [PortalSession::ENTRY_PERMISSION]);
    $valid = User::factory()->unverified()->create();
    $invalid = User::factory()->unverified()->create();
    $cleared = User::factory()->unverified()->create();
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $offer = $this->postJson('/api/v1/users/invitations', newInvitationBody('continuation@example.test', $role))->assertCreated()->json();
    foreach ([[$valid, $offer['manual_code'], false], [$invalid, str_repeat('X', 43), false], [$cleared, str_repeat('Y', 43), true]] as [$target, $code, $clear]) {
        $this->actingAs($target, 'web')->withSession(invitationSession($target));
        $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
        if ($clear) {
            $this->deleteJson('/api/v1/invitations/prepare')->assertNoContent();
        }
        $signed = URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $target->id, 'hash' => sha1($target->email)], absolute: false);
        $this->get($signed)->assertRedirect('/verify-email?verified=1'.($clear ? '' : '&invitation=continue'));
        expect($target->fresh()->getAllPermissions())->toHaveCount(0);
    }
});

it('exports only the selected authorized invitation projection with current filters and timezone', function (): void {
    $actor = invitationActor(['users.view', 'users.invitations.manage', 'users.export']);
    $actor->preferences()->updateOrCreate([], ['timezone' => 'Asia/Jakarta']);
    $first = User::factory()->create(['name' => '=Export QA Alpha', 'email' => 'alpha-invite@example.test']);
    $second = User::factory()->create(['name' => 'Export QA Bravo', 'email' => 'bravo-invite@example.test']);
    $ignored = User::factory()->create(['name' => 'Ignored']);
    $role = invitationRole('Export Role', [PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($actor, 'web')->withSession(invitationSession($actor));
    $alpha = $this->withSession(invitationSession($actor))->postJson('/api/v1/users/invitations', issueBody($first, $role))->assertCreated()->json();
    $this->withSession(invitationSession($actor))->postJson('/api/v1/users/invitations', issueBody($second, $role))->assertCreated();
    $this->withSession(invitationSession($actor))->postJson('/api/v1/users/invitations', issueBody($ignored, $role))->assertCreated();
    $filters = ['search' => 'Export QA', 'state' => 'pending', 'sort' => 'recipient', 'direction' => 'asc'];
    $this->getJson('/api/v1/users/invitations?'.http_build_query($filters))->assertOk()->assertJsonPath('total', 2);
    $input = ['filters' => $filters, 'columns' => ['recipient_name', 'role', 'state', 'expires_at']];
    $this->freezeTime();
    $csv = $this->postJson('/api/v1/users/invitations/export', $input)
        ->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8')
        ->assertHeader('Content-Disposition', 'attachment; filename="'.ExportDocument::filename('users-invitations', now()->setTimezone('Asia/Jakarta'), ExportFormat::Csv).'"')
        ->assertHeader('Cache-Control', 'no-store, private')->getContent();
    expect($csv)->toContain('recipient_name,role,state,expires_at', "'=Export QA Alpha", 'Export QA Bravo', '+07:00')
        ->not->toContain($alpha['manual_code'], 'token_digest', 'alpha-invite@example.test', 'Ignored');
    expect(strpos($csv, '=Export QA Alpha'))->toBeLessThan(strpos($csv, 'Export QA Bravo'));
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->where('causer_id', $actor->id)->where('event', 'invitations.exported')->where('properties->row_count', 2)->exists())->toBeTrue();
    $this->postJson('/api/v1/users/invitations/export', [...$input, 'columns' => ['manual_code']])->assertUnprocessable();
    $this->postJson('/api/v1/users/invitations/export', [...$input, 'filters' => ['page' => 1]])->assertUnprocessable();
    $this->postJson('/api/v1/users/invitations/export', [...$input, 'columns' => ['role', 'role']])->assertUnprocessable();
    $reader = invitationActor(['users.view', 'users.invitations.manage']);
    $this->actingAs($reader, 'web')->withSession(invitationSession($reader))->postJson('/api/v1/users/invitations/export', $input)->assertForbidden();
    $exporter = invitationActor(['users.view', 'users.export']);
    $this->actingAs($exporter, 'web')->withSession(invitationSession($exporter))->postJson('/api/v1/users/invitations/export', $input)->assertForbidden();
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->count())->toBe(1);
    $this->actingAs($actor, 'web')->withSession(invitationSession($actor));
    $response = $this->postJson('/api/v1/users/invitations/export', [...$input, 'format' => 'xlsx'])->assertOk()
        ->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect($response->headers->get('Content-Disposition'))->toMatch('/^attachment; filename="users-invitations-\d{8}-\d{6}\+0700\.xlsx"$/');
    expect($response->getContent())->toStartWith("PK\x03\x04");

});

it('keeps exact team invitation exports confined to Users Console global authorization', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $actor = invitationActor(['users.view', 'users.invitations.manage', 'users.export']);
        $this->actingAs($actor, 'web')->withSession(invitationSession($actor))
            ->postJson('/api/v1/users/invitations/export', ['team_id' => (string) Str::uuid7(), 'filters' => [], 'columns' => ['recipient_name']])->assertForbidden();

        return;
    }
    $actor = invitationActor(['users.view', 'users.invitations.manage', 'users.export', 'teams.view', 'teams.invitations.manage']);
    $team = Team::create(['name' => 'Export Team Alpha', 'active' => true]);
    $other = Team::create(['name' => 'Export Team Bravo', 'active' => true]);
    $teamRole = TeamRole::create(['team_id' => $team->id, 'name' => 'Alpha Reader', 'active' => true])->refresh();
    $otherRole = TeamRole::create(['team_id' => $other->id, 'name' => 'Bravo Reader', 'active' => true])->refresh();
    $a = User::factory()->create(['name' => 'Alpha Recipient']);
    $b = User::factory()->create(['name' => 'Bravo Recipient']);
    $app = User::factory()->create(['name' => 'App Recipient']);
    $appRole = invitationRole('App Reader', [PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($actor, 'web')->withSession(invitationSession($actor));
    $this->withSession(invitationSession($actor))->postJson('/api/v1/teams/'.$team->id.'/invitations', issueBody($a, $teamRole))->assertCreated();
    $this->withSession(invitationSession($actor))->postJson('/api/v1/teams/'.$other->id.'/invitations', issueBody($b, $otherRole))->assertCreated();
    $this->withSession(invitationSession($actor))->postJson('/api/v1/users/invitations', issueBody($app, $appRole))->assertCreated();
    $input = ['filters' => [], 'columns' => ['recipient_name', 'role']];
    $csv = $this->postJson('/api/v1/users/invitations/export', [...$input, 'team_id' => $team->id])->assertOk()->getContent();
    expect($csv)->toContain('Alpha Recipient', 'Alpha Reader')->not->toContain('Bravo Recipient', 'App Recipient');
    $csv = $this->postJson('/api/v1/users/invitations/export', $input)->assertOk()->getContent();
    expect($csv)->toContain('App Recipient')->not->toContain('Alpha Recipient', 'Bravo Recipient');
    $scoped = invitationActor(['users.view', 'users.invitations.manage', 'users.export']);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $scoped->id, 'active' => true, 'team_admin' => true]);
    $this->actingAs($scoped, 'web')->withSession(invitationSession($scoped));
    $this->postJson('/api/v1/users/invitations/export', [...$input, 'team_id' => $team->id])->assertForbidden();
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->count())->toBe(2);
});

it('keeps invitation registry filters and exports aligned across expiry, policy epoch and literal search', function (): void {
    $issuer = invitationActor(['users.view', 'users.invitations.manage', 'users.export']);
    $role = invitationRole('Registry fixture entry', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $names = ['Registry 100% Expired', 'Registry 100% Invalidated', 'Registry 100X Pending'];
    $receipts = [];
    $this->actingAs($issuer, 'web');
    foreach ($names as $name) {
        $target = User::factory()->create(['name' => $name]);
        $receipts[] = $this->withSession(invitationSession($issuer))->postJson($base, issueBody($target, $role))->assertCreated()->json();
    }
    $expired = $receipts[0]['invitation']['id'];
    $invalidated = $receipts[1]['invitation']['id'];
    $pending = $receipts[2]['invitation']['id'];
    DB::table('invitations')->whereIn('id', [$expired, $invalidated])->increment('invitation_epoch');
    DB::table('invitations')->where('id', $expired)->update(['expires_at' => now()->subMinute()]);
    $events = DB::table('activity_log')->whereIn('log_name', ['invitation', 'request', 'default_access'])->count();

    $literal = ['search' => '100%', 'sort' => 'recipient', 'direction' => 'asc'];
    $list = $this->getJson($base.'?'.http_build_query([...$literal, 'page' => 999]))->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('current_page', 1)->assertJsonPath('total', 2)
        ->assertJsonPath('data.0.id', $expired)->assertJsonPath('data.0.state', 'expired')
        ->assertJsonPath('data.1.id', $invalidated)->assertJsonPath('data.1.state', 'invalidated')->json('data');
    expect(json_encode($list))->not->toContain($receipts[0]['manual_code'], $receipts[1]['manual_code'], 'token_digest');
    $this->getJson($base.'?'.http_build_query([...$literal, 'state' => 'pending']))->assertOk()->assertJsonPath('total', 0);
    $this->getJson($base.'?state=pending')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $pending);
    foreach (['expired' => $names[0], 'invalidated' => $names[1]] as $state => $name) {
        $filters = [...$literal, 'state' => $state];
        $this->getJson($base.'?'.http_build_query($filters))->assertOk()->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.recipient_name', $name)->assertJsonPath('data.0.state', $state);
        $csv = $this->postJson($base.'/export', ['filters' => $filters, 'columns' => ['recipient_name', 'state']])->assertOk()->getContent();
        expect($csv)->toContain($name, $state)->not->toContain($names[2], 'token_digest');
    }
    expect(DB::table('activity_log')->whereIn('log_name', ['invitation', 'request', 'default_access'])->count())->toBe($events);
    expect(DB::table('activity_log')->where('log_name', 'directory_export')->count())->toBe(2);
    foreach ([$expired, $invalidated, $pending] as $id) {
        $this->assertDatabaseHas('invitations', ['id' => $id, 'state' => 'pending', 'version' => 1]);
    }
    $reader = invitationActor(['users.view']);
    $this->actingAs($reader, 'web')->withSession(invitationSession($reader));
    $this->getJson($base.'?state=unknown')->assertUnprocessable()->assertJsonValidationErrors('state');
    $this->getJson($base)->assertForbidden();
});

it('preserves one-use manager proof across denied, stale and committed invitation changes without assigning the recipient', function (): void {
    Queue::fake();
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage']);
    $target = User::factory()->create();
    $role = invitationRole('Manager proof fixture', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $this->postJson($base, [...issueBody($target, $role), 'role_definition_version' => 2])->assertConflict();
    $this->assertDatabaseCount('invitations', 0);
    $receipt = $this->postJson($base, issueBody($target, $role))->assertCreated()->json();
    $id = $receipt['invitation']['id'];
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 1, 'expires_in_hours' => 24])->assertStatus(423);
    $this->withSession(invitationSession($issuer));
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 2, 'expires_in_hours' => 24])->assertConflict();
    $this->assertDatabaseHas('invitations', ['id' => $id, 'version' => 1, 'generation' => 1, 'state' => 'pending']);
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 1, 'expires_in_hours' => 24])->assertOk()->assertJsonPath('invitation.version', 2);
    $this->postJson($base.'/'.$id.'/revoke', ['version' => 2, 'reason' => 'Retire fixture'])->assertStatus(423);
    $this->withSession(invitationSession($issuer));
    $this->postJson($base.'/'.$id.'/revoke', ['version' => 1, 'reason' => 'Retire fixture'])->assertConflict();
    $this->assertDatabaseHas('invitations', ['id' => $id, 'version' => 2, 'generation' => 2, 'state' => 'pending']);
    $this->postJson($base.'/'.$id.'/revoke', ['version' => 2, 'reason' => 'Retire fixture'])->assertOk()->assertJsonPath('invitation.version', 3)->assertJsonPath('invitation.state', 'revoked');
    $this->postJson($base.'/'.$id.'/revoke', ['version' => 3, 'reason' => 'Repeat fixture'])->assertStatus(423);
    $this->assertDatabaseHas('invitations', ['id' => $id, 'version' => 3, 'generation' => 2, 'state' => 'revoked', 'resolution_reason' => 'Retire fixture']);
    expect($target->fresh()->roles()->count())->toBe(0);
    Queue::assertNotPushed(SendPortalInvitation::class);
    Notification::assertNotSentTo($target, PortalInvitation::class);
});

it('returns the committed invitation failure receipt without leaking a secret when dispatch fails after issue or rotation', function (): void {
    Queue::fake();
    Notification::fake();
    $issuer = invitationActor(['users.view', 'users.invitations.manage']);
    $recipient = User::factory()->create();
    $role = invitationRole('Dispatch failure fixture', [PortalSession::ENTRY_PERMISSION]);
    $base = '/api/v1/users/invitations';
    config(['mail.default' => 'smtp', 'mail.mailers.smtp.timeout' => 10]);
    Bus::partialMock()->shouldReceive('dispatch')->with(Mockery::type(SendPortalInvitation::class))->twice()->andThrow(new RuntimeException('Synthetic dispatch error'));
    $this->actingAs($issuer, 'web')->withSession(invitationSession($issuer));
    $issued = $this->postJson($base, issueBody($recipient, $role, 'email_link'))->assertCreated()->assertJsonPath('manual_code', null)->assertJsonPath('invitation.version', 2)->assertJsonPath('invitation.delivery_state', 'failed')->json();
    $id = $issued['invitation']['id'];
    $this->assertDatabaseHas('invitations', ['id' => $id, 'state' => 'pending', 'version' => 2, 'generation' => 1, 'delivery_attempts' => 1, 'sent_at' => null]);
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 2, 'expires_in_hours' => 24])->assertStatus(423);
    $rotated = $this->withSession(invitationSession($issuer))->postJson($base.'/'.$id.'/rotate', ['version' => 2, 'expires_in_hours' => 24])->assertOk()->assertJsonPath('manual_code', null)->assertJsonPath('invitation.version', 4)->assertJsonPath('invitation.delivery_state', 'failed')->json();
    $this->assertDatabaseHas('invitations', ['id' => $id, 'state' => 'pending', 'version' => 4, 'generation' => 2, 'delivery_attempts' => 1, 'sent_at' => null]);
    expect(json_encode([$issued, $rotated, DB::table('activity_log')->whereIn('log_name', ['invitation', 'request', 'default_access'])->where('target_ref', $id)->get()]))->not->toContain('Synthetic dispatch error', 'token_digest');
    $this->assertDatabaseHas('activity_log', ['log_name' => 'invitation', 'target_ref' => $id, 'event' => 'delivery_failed', 'causer_id' => null, 'revision' => 4]);
    $this->assertDatabaseMissing('activity_log', ['log_name' => 'invitation', 'target_ref' => $id, 'event' => 'delivery_sent']);
    Queue::assertNotPushed(SendPortalInvitation::class);
    Notification::assertNotSentTo($recipient, PortalInvitation::class);
});
