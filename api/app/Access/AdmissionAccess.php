<?php

namespace App\Access;

use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Realtime\AuthorizationInvalidation;
use App\Teams\TeamAccess;
use App\Teams\TeamMembershipService;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class AdmissionAccess
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly InstallationProfile $installation,
        private readonly AppRoleDirectory $roles,
        private readonly TeamAccess $teamAccess,
        private readonly TeamMembershipService $membership,
    ) {}

    public function teamsEnabled(): bool
    {
        return $this->installation->verifyMarker() === TeamsMode::TeamWorkspace;
    }

    public function actor(Request $request, bool $manager = false, bool $lock = false): User
    {
        $state = $this->portal->state($request);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        $allowed = $manager && ! $workspace ? ['authenticated'] : ['authenticated', 'access_required', 'team_workspace'];
        abort_unless($actor->isActive() && $actor->hasVerifiedEmail() && in_array($state, $allowed, true), 403);
        if ($workspace) {
            abort_unless(in_array($state, ['authenticated', 'team_workspace'], true)
                && app(TeamWorkspaceAccess::class)->eligible($actor, (string) $request->route('team')), 404);
        }
        if ($lock) {
            $actor = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($actor->isActive() && $actor->hasVerifiedEmail()
                && hash_equals($this->portal->credentialFingerprint($actor), (string) $request->session()->get('portal.credential_proof')), 403);
            Auth::guard('web')->setUser($actor);
            $state = $this->portal->state($request);
            abort_unless(in_array($state, $allowed, true), 403);
            if ($workspace) {
                abort_unless(in_array($state, ['authenticated', 'team_workspace'], true)
                    && app(TeamWorkspaceAccess::class)->eligible($actor, (string) $request->route('team')), 404);
            }
        }

        return $actor;
    }

    public function freshProof(Request $request): void
    {
        $confirmed = $request->session()->get('auth.password_confirmed_at');
        $now = now()->timestamp;
        abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
    }

    public function team(?string $id, bool $lock = false): ?Team
    {
        if ($id === null) {
            return null;
        }
        abort_unless($this->teamsEnabled(), 404);

        return $lock ? $this->membership->lockTeam($id) : Team::query()->useWritePdo()->whereKey($id)->firstOrFail();
    }

    public function authorizeManager(User $actor, ?Team $team, bool $invitation, bool $workspace = false): void
    {
        abort_unless($actor->isActive() && $actor->hasVerifiedEmail(), 403);
        if ($workspace) {
            abort_unless($team !== null && app(TeamWorkspaceAccess::class)->eligible($actor, (string) $team->getKey()), 404);
        } else {
            abort_unless($this->hasEntry($actor), 403);
        }
        if ($team !== null) {
            $this->teamAccess->authorize($actor, $team, $invitation ? 'manage_invitations' : 'manage_requests', $workspace);

            return;
        }
        if (! $invitation) {
            abort_if($this->teamsEnabled(), 404);
        }
        $needed = $invitation ? 'users.invitations.manage' : 'users.requests.manage';
        $capabilities = $this->portal->grantedCapabilities($actor);
        abort_unless(in_array($needed, $capabilities, true) && (! $invitation || in_array('users.view', $capabilities, true)), 403);
    }

    public function hasEntry(User $user): bool
    {
        return in_array(PortalSession::ENTRY_PERMISSION, $this->portal->grantedCapabilities($user), true);
    }

    public function canDiscoverTeams(User $user): bool
    {
        // A team being active is not an opt-in to discoverability.
        return $this->teamAccess->global($user, TeamAccess::VIEW);
    }

    public function canRequestTeam(User $user, Team $team): bool
    {
        return $team->active && ($this->canDiscoverTeams($user) || $team->access_requests_open);
    }

    /** @return array{name:string,version:int,permissions:list<string>} */
    public function role(User $issuer, ?Team $team, string $roleId, bool $invitation = false, bool $workspace = false): array
    {
        if ($team === null) {
            $this->roles->assignable($issuer, $roleId);
            $role = $this->roles->show($roleId);

            $version = $invitation ? (int) DB::table('app_role_definitions')->useWritePdo()->where('role_id', $roleId)->value('definition_version') : $role['version'];
            abort_unless($version >= 1, 503, 'Role revision is unavailable.');

            return ['name' => $role['name'], 'version' => $version, 'permissions' => $role['permissions']];
        }
        $permissions = $this->membership->rolePermissions($team, [$roleId]);
        $this->teamAccess->assertRoleGrant($issuer, $team, $permissions, $invitation ? TeamAccess::INVITATIONS : TeamAccess::REQUESTS, $workspace);
        $role = TeamRole::query()->where('team_id', $team->getKey())->whereKey($roleId)->where('active', true)->firstOrFail();
        $version = (int) $role->getAttribute($invitation ? 'definition_version' : 'version');
        abort_unless($version >= 1, 503, 'Role revision is unavailable.');

        return ['name' => $role->name, 'version' => $version, 'permissions' => $permissions];
    }

    /** @param list<string> $rolePermissions */
    public function eligible(User $recipient, ?Team $team, array $rolePermissions, ?string $roleId = null, bool $allowTeamOnly = false): void
    {
        abort_unless($recipient->isActive() && $recipient->hasVerifiedEmail(), 409, 'The account is not eligible.');
        if ($team === null) {
            abort_unless($this->hasEntry($recipient) || in_array(PortalSession::ENTRY_PERMISSION, $rolePermissions, true), 409, 'Choose a role that provides application entry.');
            if ($roleId !== null) {
                abort_if($recipient->roles()->whereKey($roleId)->exists(), 409, 'The account already has this role.');
            }

            return;
        }
        abort_unless($team->active && ($allowTeamOnly ? $this->membership->isEligibleWorkspaceAccount((int) $recipient->getKey()) : $this->hasEntry($recipient)), 409, 'The account is not eligible for this team.');
        abort_if(TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $recipient->getKey())->where('active', true)->exists(), 409, 'The account already belongs to this team.');
    }

    public function grantLocked(User $issuer, User $recipient, ?Team $team, string $roleId, string $action): void
    {
        abort_if($issuer->is($recipient), 403);
        if ($team === null) {
            if ($this->roles->grantLocked($issuer, $recipient, $roleId)) {
                User::query()->whereKey($recipient->getKey())->increment('access_revision');
                app(AuthorizationInvalidation::class)->accounts([(int) $recipient->getKey()]);
            }

            return;
        }
        $membership = $this->membership->grantLocked($team, $recipient, [$roleId]);
        $this->membership->recordChangeLocked($team, $issuer, $action, (string) $membership->getKey(), ['user_id' => (string) $recipient->getKey(), 'role_id' => $roleId]);
    }

    public function record(string $resource, string $id, ?User $actor, string $action, int $version): void
    {
        DB::table('portal_admission_events')->insert([
            'id' => (string) Str::uuid7(), 'resource' => $resource, 'resource_id' => $id,
            'actor_user_id' => $actor?->getKey(), 'action' => $action, 'version' => $version, 'created_at' => now(),
        ]);
    }
}
