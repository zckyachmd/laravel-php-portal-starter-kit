<?php

use App\Enums\Exports\ExportFormat;
use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Models\UserProfileMedia;
use App\Services\Auth\PortalSession;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('projects only the existing session fields for each admission state', function (string $state): void {
    setForceMfaFixture($state === 'mfa_enrollment_required');
    if ($state === 'team_workspace' && ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspace is not installed.');
    }
    $user = $state === 'verification_required' ? User::factory()->unverified()->create() : User::factory()->create();
    if (in_array($state, ['authenticated', 'verification_required', 'password_change_required', 'mfa_enrollment_required'], true)) {
        $user->givePermissionTo(['users.view', 'admin.console.enter']);
    }
    if ($state === 'password_change_required') {
        $user->forceFill(['password_change_required' => true])->save();
    }
    if ($state === 'team_workspace') {
        $team = Team::create(['name' => 'Synthetic descriptor team', 'description' => '']);
        TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => true]);
    }
    $revision = (string) Str::uuid();
    UserProfileMedia::query()->create(['user_id' => $user->id, 'avatar_revision' => $revision, 'avatar_image' => base64_encode('synthetic descriptor fixture')]);
    $user->refresh();
    $proof = app(PortalSession::class)->credentialFingerprint($user);
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => $proof]);
    $expected = [
        'state' => $state,
        'user' => [
            'id' => (string) $user->getKey(), 'name' => $user->name, 'username' => $user->username,
            'email' => $user->email, 'email_verified' => $user->hasVerifiedEmail(), 'access_revision' => (int) $user->access_revision,
            'avatar_revision' => in_array($state, ['authenticated', 'team_workspace'], true) ? $revision : null,
        ],
        'capabilities' => $state === 'authenticated' ? ['admin.console.enter', 'users.view'] : [],
        'mfa_required' => $state === 'mfa_enrollment_required',
    ];
    if (in_array($state, ['authenticated', 'team_workspace'], true)) {
        $expected['export_formats'] = ExportFormat::supported();
    }
    if ($state === 'password_change_required') {
        $expected['password_change_reason'] = 'first_login';
    }
    $this->getJson('/api/v1/auth/session')->assertOk()->assertExactJson($expected)->assertHeader('Cache-Control', 'no-store, private');
    if ($state === 'authenticated') {
        $this->getJson('/api/v1/access')->assertOk()->assertExactJson(['capabilities' => ['admin.console.enter', 'users.view']]);
    } else {
        $this->getJson('/api/v1/access')->assertForbidden();
    }
})->with(['verification_required', 'password_change_required', 'mfa_enrollment_required', 'access_required', 'authenticated', 'team_workspace']);

it('does not project an identity from an invalid credential session', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create();
    $user->givePermissionTo('admin.console.enter');
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => 'invalid-fixture-proof']);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertExactJson([
        'state' => 'guest', 'user' => null, 'capabilities' => [], 'mfa_required' => false,
    ])->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson('/api/v1/access')->assertUnauthorized();
});
