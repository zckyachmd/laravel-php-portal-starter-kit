<?php

namespace App\Services\Teams;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Audit\AdministrationActivity;
use App\Services\Installation\InstallationProfile;
use App\Services\Realtime\AuthorizationInvalidation;
use App\Support\CanonicalUserId;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use LogicException;

final class TeamMembershipService
{
    public function __construct(private readonly InstallationProfile $profile) {}

    public function lockTeam(string $id): Team
    {
        $this->requireTransaction();

        return Team::query()->useWritePdo()->whereKey($id)->lockForUpdate()->firstOrFail();
    }

    public function lockRecipient(string $id): User
    {
        $this->requireTransaction();
        CanonicalUserId::parse($id);

        return User::query()->whereKey($id)->lockForUpdate()->firstOrFail();
    }

    public function lockMembership(Team $team, string $id): TeamMembership
    {
        $this->requireTransaction();

        return TeamMembership::query()->where('team_id', $team->getKey())->whereKey($id)->lockForUpdate()->firstOrFail();
    }

    /** @return list<string> */
    public function assignedRolesLocked(Team $team, TeamMembership $member): array
    {
        $this->requireTransaction();

        return DB::table('team_role_assignments')->where('team_id', $team->getKey())->where('membership_id', $member->getKey())->orderBy('team_role_id')->pluck('team_role_id')->all();
    }

    public function assertVersion(Team $team, int $version): void
    {
        abort_unless($team->version === $version, 409, 'Team changed. Reload the current details.');
        abort_if($team->version >= 9007199254740990, 503, 'Team version unavailable.');
    }

    public function assertEligible(User $recipient): void
    {
        if (! $this->isEligibleWorkspaceAccount((string) $recipient->getKey())) {
            throw ValidationException::withMessages(['user_id' => ['Choose an active, verified account.']]);
        }
    }

    /** @param list<string> $roleIds
     * @return list<string>
     */
    public function rolePermissions(Team $team, array $roleIds): array
    {
        $roles = DB::table('team_roles')->useWritePdo()->where('team_id', $team->getKey())
            ->where('active', true)->whereIn('id', $roleIds)->pluck('id')->all();
        if (count($roles) !== count($roleIds)) {
            throw ValidationException::withMessages(['role_ids' => ['Choose active roles belonging to this team.']]);
        }

        return DB::table('team_role_permissions')->useWritePdo()->where('team_id', $team->getKey())
            ->whereIn('team_role_id', $roleIds)->distinct()->orderBy('permission_key')->pluck('permission_key')->all();
    }

    /**
     * Exact grant inside the shared access mutation lock + transaction.
     * The caller authorizes the actor/offer, verifies the team version and records the event.
     *
     * @param  list<string>  $roleIds
     */
    public function grantLocked(Team $team, User $recipient, array $roleIds, bool $teamAdmin = false): TeamMembership
    {
        $this->requireTransaction();
        abort_unless($team->active, 409, 'The team is archived.');
        $this->assertEligible($recipient);
        if ($teamAdmin) {
            $this->assertEligibleAdmin((string) $recipient->getKey());
        }
        $this->rolePermissions($team, $roleIds);
        $this->assertRoleRequirement($roleIds, $teamAdmin);
        $membership = TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $recipient->getKey())->lockForUpdate()->first();
        abort_if($membership?->active, 409, 'The account already belongs to this team.');
        if ($membership === null) {
            $membership = TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $recipient->getKey(), 'active' => true, 'team_admin' => $teamAdmin]);
        } else {
            $membership->update(['active' => true, 'team_admin' => $teamAdmin]);
        }
        $this->replaceRoles($team, $membership, $roleIds);
        $this->bumpUserRevision((string) $recipient->getKey());

        return $membership;
    }

    /** @param list<string> $roleIds */
    public function updateLocked(Team $team, TeamMembership $membership, array $roleIds, bool $teamAdmin): void
    {
        $this->requireTransaction();
        abort_unless($team->active && $membership->active && $membership->team_id === $team->getKey(), 409);
        $recipient = User::query()->whereKey($membership->user_id)->lockForUpdate()->firstOrFail();
        $this->assertEligible($recipient);
        $this->rolePermissions($team, $roleIds);
        $this->assertRoleRequirement($roleIds, $teamAdmin);
        if ($teamAdmin && ! $membership->team_admin) {
            $this->assertEligibleAdmin($membership->user_id);
        }
        if ($membership->team_admin && ! $teamAdmin && $this->isEligibleWorkspaceAccount($membership->user_id)) {
            $this->assertAnotherAdmin($team, (string) $membership->user_id);
        }
        $membership->update(['team_admin' => $teamAdmin]);
        $this->replaceRoles($team, $membership, $roleIds);
        $this->bumpUserRevision((string) $membership->user_id);
    }

    public function removeLocked(Team $team, TeamMembership $membership): void
    {
        $this->requireTransaction();
        abort_unless($team->active && $membership->active && $membership->team_id === $team->getKey(), 409);
        if ($membership->team_admin && $this->isEligibleWorkspaceAccount($membership->user_id)) {
            $this->assertAnotherAdmin($team, (string) $membership->user_id);
        }
        $membership->update(['active' => false, 'team_admin' => false]);
        $this->replaceRoles($team, $membership, []);
        $this->bumpUserRevision((string) $membership->user_id);
    }

    public function assertCanDeactivateUserLocked(User $target): void
    {
        $this->requireTransaction();
        if ($this->profile->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }
        $teamIds = $this->eligibleAdmins()->where('membership.user_id', $target->getKey())
            ->join('teams as team', 'team.id', '=', 'membership.team_id')->where('team.active', true)
            ->orderBy('membership.team_id')->pluck('membership.team_id')->all();
        // AccessMutationLock is shared with all membership and user lifecycle writes.
        foreach ($teamIds as $teamId) {
            $team = $this->lockTeam($teamId);
            $this->assertAnotherAdmin($team, (string) $target->getKey());
        }
    }

    /** @param list<string> $lostUserIds */
    public function assertTeamAdminsAfterEntryLossLocked(array $lostUserIds): void
    {
        $this->requireTransaction();
        if ($lostUserIds === [] || $this->profile->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }
        $teamIds = DB::table('team_memberships as membership')->useWritePdo()
            ->join('teams as team', 'team.id', '=', 'membership.team_id')
            ->where('membership.active', true)->where('membership.team_admin', true)->where('team.active', true)
            ->whereIn('membership.user_id', $lostUserIds)->distinct()->orderBy('membership.team_id')->pluck('membership.team_id')->all();
        foreach ($teamIds as $teamId) {
            $this->assertAnotherAdmin($this->lockTeam($teamId));
        }
    }

    public function assertRoleArchiveSafeLocked(Team $team, TeamRole $role): void
    {
        $this->requireTransaction();
        $affected = DB::table('team_memberships as membership')->useWritePdo()
            ->where('membership.team_id', $team->getKey())->where('membership.active', true)->where('membership.team_admin', false)
            ->whereExists(fn ($query) => $query->selectRaw('1')->from('team_role_assignments as assigned')
                ->whereColumn('assigned.team_id', 'membership.team_id')->whereColumn('assigned.membership_id', 'membership.id')
                ->where('assigned.team_role_id', $role->getKey()));
        $this->withoutActiveRole($affected, (string) $role->getKey());
        abort_if($affected->exists(), 409, 'Reassign or remove ordinary members whose only active role is this role before archiving.');
    }

    public function assertRestorableLocked(Team $team): void
    {
        $this->requireTransaction();
        $this->assertAnotherAdmin($team);
        $ordinary = DB::table('team_memberships as membership')->useWritePdo()
            ->where('membership.team_id', $team->getKey())->where('membership.active', true)->where('membership.team_admin', false);
        $this->withoutActiveRole($ordinary);
        abort_if($ordinary->exists(), 409, 'The archived team contains an ordinary membership without an active business role. Review the existing memberships before restoring.');
    }

    private function withoutActiveRole(Builder $memberships, ?string $excludedRole = null): void
    {
        $memberships->whereNotExists(function (Builder $query) use ($excludedRole): void {
            $query->selectRaw('1')->from('team_role_assignments as assigned')
                ->join('team_roles as role', function ($join): void {
                    $join->on('role.team_id', '=', 'assigned.team_id')->on('role.id', '=', 'assigned.team_role_id');
                })
                ->whereColumn('assigned.team_id', 'membership.team_id')->whereColumn('assigned.membership_id', 'membership.id')
                ->where('role.active', true);
            if ($excludedRole !== null) {
                $query->where('role.id', '<>', $excludedRole);
            }
        });
    }

    public function isEligibleWorkspaceAccount(string $userId): bool
    {
        return AppAdminInvariant::eligibleVerifiedAccounts()->where('users.id', $userId)->exists();
    }

    private function assertEligibleAdmin(string $userId): void
    {
        if (! $this->isEligibleWorkspaceAccount($userId)) {
            throw ValidationException::withMessages(['user_id' => ['Choose an active, verified account with an eligible credential.']]);
        }
    }

    public function effectiveAdminCount(Team $team): int
    {
        return $this->eligibleAdmins()->where('membership.team_id', $team->getKey())->count();
    }

    public function assertAnotherAdmin(Team $team, ?string $excludeUserId = null): void
    {
        $query = $this->eligibleAdmins()->where('membership.team_id', $team->getKey());
        if ($excludeUserId !== null) {
            $query->where('membership.user_id', '<>', $excludeUserId);
        }
        abort_unless($query->exists(), 409, 'Keep at least one eligible team administrator.');
    }

    /** @param array<string,mixed> $details */
    public function recordChangeLocked(Team $team, User $actor, string $action, ?string $targetId, array $details = []): void
    {
        $this->requireTransaction();
        $this->assertVersion($team, $team->version);
        $version = $team->version + 1;
        $changed = Team::query()->whereKey($team->getKey())->where('version', $team->version)
            ->update(['version' => $version, 'updated_at' => now()]);
        abort_unless($changed === 1, 409, 'Team changed. Reload the current details.');
        app(AdministrationActivity::class)->team($team, $actor, $action, $targetId, $version, $details);
        $team->refresh();
    }

    public function bumpAffectedUserRevisionsLocked(Team $team, ?string $roleId = null): void
    {
        $this->requireTransaction();
        $members = DB::table('team_memberships')->where('team_id', $team->getKey())->where('active', true);
        if ($roleId !== null) {
            $members->whereExists(fn ($query) => $query->selectRaw('1')->from('team_role_assignments')
                ->where('team_id', $team->getKey())->where('team_role_id', $roleId)->whereColumn('membership_id', 'team_memberships.id'));
        }
        $accounts = User::query()->whereIn('id', $members->select('user_id'));
        abort_if((clone $accounts)->where('access_revision', '>=', 9007199254740990)->exists(), 503, 'Account access version unavailable.');
        $accounts->increment('access_revision');
        app(AuthorizationInvalidation::class)->affected($accounts);
    }

    private function bumpUserRevision(string $userId): void
    {
        $changed = User::query()->whereKey($userId)->where('access_revision', '<', 9007199254740990)->increment('access_revision');
        abort_unless($changed === 1, 503, 'Account access version unavailable.');
        app(AuthorizationInvalidation::class)->accounts([$userId]);
    }

    public function eligibleAdmins(): Builder
    {
        return DB::table('team_memberships as membership')->useWritePdo()
            ->join('users as account', 'account.id', '=', 'membership.user_id')
            ->where('membership.active', true)->where('membership.team_admin', true)
            ->whereIn('membership.user_id', AppAdminInvariant::eligibleVerifiedAccounts()->select('users.id'));
    }

    /** @param list<string> $roleIds */
    private function assertRoleRequirement(array $roleIds, bool $admin): void
    {
        if ($roleIds === [] && ! $admin) {
            throw ValidationException::withMessages(['role_ids' => ['Choose at least one business role for an ordinary member.']]);
        }
    }

    /** @param list<string> $roleIds */
    private function replaceRoles(Team $team, TeamMembership $membership, array $roleIds): void
    {
        DB::table('team_role_assignments')->where('team_id', $team->getKey())->where('membership_id', $membership->getKey())->delete();
        foreach ($roleIds as $roleId) {
            TeamRoleAssignment::create(['team_id' => $team->getKey(), 'membership_id' => $membership->getKey(), 'team_role_id' => $roleId]);
        }
    }

    private function requireTransaction(): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Team mutation requires the shared access transaction.');
    }
}
