<?php

namespace Database\Seeders;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\AppRoleDirectory;
use App\Services\Access\PermissionCatalog;
use App\Services\Installation\InstallationProfile;
use App\Services\Teams\TeamMembershipService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use RuntimeException;
use Spatie\Permission\Models\Role;

final class ManagementDemoSeeder extends Seeder
{
    private const MARKER = 'Management demo fixture v1; synthetic data.';

    private const ACCOUNTS = [
        'raka' => ['Raka Pratama', true, true],
        'ayu' => ['Ayu Prasetya', true, true],
        'nadia' => ['Nadia Arini', true, true],
        'maya' => ['Maya Putri', true, true],
        'dimas' => ['Dimas Hartono', true, true],
        'sari' => ['Sari Melati', false, true],
        'fajar' => ['Fajar Wibowo', true, false],
    ];

    private const ROLES = ['Demo Directory Viewer', 'Demo Navigation Reader', 'Demo Retired Role'];

    private const TEAMS = ['Demo Operations', 'Demo Quality', 'Demo Support'];

    private const PERMISSIONS = ['admin.console.enter', 'modules.view'];

    public function run(): void
    {
        $this->assertLocalTarget();
        $teams = app(InstallationProfile::class)->verify() === TeamsMode::TeamWorkspace;
        DB::beginTransaction();
        try {
            $created = $this->seedLocked($teams);
            if ($created) {
                DB::commit();
            } else {
                DB::rollBack();
            }
        } catch (\Throwable $error) {
            DB::rollBack();
            throw $error;
        }
        $this->command?->info($created ? 'Synthetic management fixture created.' : 'Existing synthetic management fixture verified; nothing changed.');
    }

    private function seedLocked(bool $teams): bool
    {
        AccessMutationLock::acquire();
        $actor = $this->protectedActor();
        $users = User::query()->where(fn ($query) => $query->whereRaw('lower(username) like ?', ['management-demo-%'])->orWhereRaw('lower(email) like ?', ['management-demo-%@example.test']))->get();
        $roles = Role::query()->whereRaw('lower(name) like ?', ['demo %'])->whereIn(DB::raw('lower(name)'), array_map(strtolower(...), self::ROLES))->get();
        $teamRecords = $teams ? Team::query()->whereIn(DB::raw('lower(name)'), array_map(strtolower(...), self::TEAMS))->get() : collect();
        if ($users->isNotEmpty() || $roles->isNotEmpty() || $teamRecords->isNotEmpty()) {
            $this->assertExistingFixture($users, $roles, $teamRecords, $teams);

            return false;
        }

        $before = AppAdminInvariant::before();
        $accounts = [];
        foreach (self::ACCOUNTS as $key => [$name, $verified, $active]) {
            $accounts[$key] = User::withoutEvents(fn () => User::query()->forceCreate([
                'name' => $name,
                'username' => self::username($key),
                'email' => self::email($key),
                'email_verified_at' => $verified ? now()->subDays(30) : null,
                'password' => Hash::make(Str::random(64)),
                'password_changed_at' => now(),
                'deactivated_at' => $active ? null : now()->subDays(3),
                'last_sign_in_at' => $verified && $active ? now()->subMinutes(30 + count($accounts) * 22) : null,
            ]));
        }
        $directory = app(AppRoleDirectory::class);
        $viewer = $directory->create($actor, self::ROLES[0], self::MARKER, self::PERMISSIONS);
        $directory->grantLocked($actor, $accounts['maya'], $viewer['id']);
        $directory->grantLocked($actor, $accounts['dimas'], $viewer['id']);
        $directory->create($actor, self::ROLES[1], self::MARKER, ['modules.view']);
        $retired = $directory->create($actor, self::ROLES[2], self::MARKER, ['modules.view']);
        $directory->archive($actor, $retired['id'], $retired['version']);
        if ($teams) {
            $this->createTeam($actor, $accounts['raka'], [$accounts['ayu'], $accounts['nadia']], self::TEAMS[0], false);
            $this->createTeam($actor, $accounts['ayu'], [$accounts['maya']], self::TEAMS[1], false);
            $this->createTeam($actor, $accounts['raka'], [], self::TEAMS[2], true);
        }
        AppAdminInvariant::assertPreserved($before);

        return true;
    }

    private function assertLocalTarget(): void
    {
        // Explicit process-scoped approval of the actual configured database.
        if (! app()->environment('local', 'testing') || ! app()->runningInConsole()) {
            throw new RuntimeException('Management demo seeding is local/testing only.');
        }
        $connection = DB::connection();
        $name = $connection->getDatabaseName();
        $expected = getenv('PORTAL_MANAGEMENT_DEMO_DATABASE');
        if ($expected === false || $expected === '' || $expected !== $name) {
            throw new RuntimeException('Confirm the exact intended synthetic database via PORTAL_MANAGEMENT_DEMO_DATABASE.');
        }
        $driver = $connection->getDriverName();
        if ($driver === 'sqlite' && ($name === ':memory:' || str_ends_with($name, '.sqlite'))) {
            return;
        }
        $hosts = (array) $connection->getConfig('host');
        if ($driver === 'pgsql' && $hosts !== [] && array_diff($hosts, ['localhost', '127.0.0.1', '::1']) === [] && preg_match('/(?:demo|test|starter|portal)/i', $name) === 1) {
            return;
        }
        throw new RuntimeException('Only an explicitly confirmed SQLite or loopback PostgreSQL demo database is eligible.');
    }

    private function protectedActor(): User
    {
        $ids = DB::table('model_has_roles')->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
            ->where('system_kind', 'super_admin')->whereNull('archived_at')->where('model_type', User::class)->pluck('model_id');
        if ($ids->count() !== 1 || AppAdminInvariant::before()['protected'] !== 1) {
            throw new RuntimeException('An existing single eligible protected administrator is required. Bootstrap separately.');
        }
        $actor = User::query()->whereKey($ids->sole())->lockForUpdate()->firstOrFail();
        $required = ['roles.view', 'roles.manage', 'users.view', 'users.assign', ...self::PERMISSIONS];
        if (app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace) {
            $required = [...$required, 'teams.view', 'teams.manage', 'teams.members.manage', 'teams.admins.manage', 'teams.roles.manage'];
        }
        if (! $actor->hasAllPermissions($required)) {
            throw new RuntimeException('The protected administrator does not have the reviewed fixture capabilities.');
        }

        return $actor;
    }

    /** @param list<User> $members */
    private function createTeam(User $actor, User $admin, array $members, string $name, bool $archived): void
    {
        $service = app(TeamMembershipService::class);
        $team = Team::create(['name' => $name, 'description' => self::MARKER, 'active' => true, 'access_requests_open' => false])->refresh();
        $initial = $service->grantLocked($team, $admin, [], true);
        $service->recordChangeLocked($team, $actor, 'team.created', (string) $team->getKey(), ['initial_admin_membership_id' => $initial->getKey(), 'access_requests_open' => false]);
        PermissionCatalog::assertTeamRolePermissions($actor, ['team.members.view']);
        $role = TeamRole::create(['team_id' => $team->getKey(), 'name' => 'Demo Participant', 'description' => self::MARKER, 'active' => true]);
        DB::table('team_role_permissions')->insert(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'permission_key' => 'team.members.view']);
        $service->recordChangeLocked($team, $actor, 'role.created', (string) $role->getKey(), ['permissions' => ['team.members.view']]);
        foreach ($members as $member) {
            $membership = $service->grantLocked($team, $member, [(string) $role->getKey()]);
            $service->recordChangeLocked($team, $actor, 'member.assigned', (string) $membership->getKey(), ['role_ids' => [(string) $role->getKey()], 'team_admin' => false]);
        }
        if ($archived) {
            $service->bumpAffectedUserRevisionsLocked($team);
            $team->update(['active' => false]);
            $service->recordChangeLocked($team, $actor, 'team.archived', (string) $team->getKey(), ['reason' => self::MARKER]);
        }
    }

    /** @param Collection<int, User> $users @param Collection<int, Role> $roles @param Collection<int, Team> $teams */
    private function assertExistingFixture(Collection $users, Collection $roles, Collection $teams, bool $hasTeams): void
    {
        $invalid = static fn () => new RuntimeException('Reserved demo identities collide or the fixture changed. No existing records were modified.');
        if ($users->count() !== count(self::ACCOUNTS) || $roles->count() !== count(self::ROLES) || $teams->count() !== ($hasTeams ? count(self::TEAMS) : 0)) {
            throw $invalid();
        }
        $ids = [];
        foreach (self::ACCOUNTS as $key => [$name, $verified, $active]) {
            $user = $users->firstWhere('username', self::username($key));
            if ($user === null || $user->email !== self::email($key) || $user->name !== $name || $user->hasVerifiedEmail() !== $verified || ($user->deactivated_at === null) !== $active || $user->permissions()->exists()) {
                throw $invalid();
            }
            $ids[$key] = $user->getKey();
            $roleNames = $user->roles()->pluck('name')->all();
            if ($roleNames !== (in_array($key, ['maya', 'dimas'], true) ? [self::ROLES[0]] : [])) {
                throw $invalid();
            }
        }
        foreach (self::ROLES as $index => $name) {
            $role = $roles->firstWhere('name', $name);
            if ($role === null) {
                throw $invalid();
            }
            $definition = app(AppRoleDirectory::class)->show((string) $role->getKey());
            if ($definition['description'] !== self::MARKER || $definition['protected'] || $definition['archived'] !== ($index === 2) || $definition['assigned_users'] !== ($index === 0 ? 2 : 0) || $definition['permissions'] !== ($index === 0 ? self::PERMISSIONS : ['modules.view'])) {
                throw $invalid();
            }
        }
        if ($hasTeams) {
            $expected = [['raka', 'ayu', 'nadia'], ['ayu', 'maya'], ['raka']];
            foreach (self::TEAMS as $index => $name) {
                $team = $teams->firstWhere('name', $name);
                if ($team === null || $team->description !== self::MARKER || $team->active !== ($index !== 2) || $team->access_requests_open) {
                    throw $invalid();
                }
                $members = DB::table('team_memberships')->where('team_id', $team->getKey())->get();
                $expectedIds = array_map(fn ($key) => (string) $ids[$key], $expected[$index]);
                if ($members->count() !== count($expectedIds) || $members->where('active', false)->isNotEmpty() || array_diff($members->pluck('user_id')->map(strval(...))->all(), $expectedIds) !== [] || $members->where('team_admin', true)->pluck('user_id')->map(strval(...))->all() !== [$expectedIds[0]]) {
                    throw $invalid();
                }
                $role = TeamRole::query()->where('team_id', $team->getKey())->sole();
                if ($role->name !== 'Demo Participant' || $role->description !== self::MARKER || ! $role->active || DB::table('team_role_permissions')->where('team_role_id', $role->getKey())->pluck('permission_key')->all() !== ['team.members.view']) {
                    throw $invalid();
                }
                foreach ($members as $member) {
                    $actual = DB::table('team_role_assignments')->where('membership_id', $member->id)->pluck('team_role_id')->all();
                    if ($actual !== ((string) $member->user_id === $expectedIds[0] ? [] : [(string) $role->getKey()])) {
                        throw $invalid();
                    }
                }
            }
            if (DB::table('team_memberships')->whereIn('user_id', array_values($ids))->whereNotIn('team_id', $teams->pluck('id')->all())->exists()) {
                throw $invalid();
            }
        }
    }

    private static function username(string $key): string
    {
        return 'management-demo-'.$key;
    }

    private static function email(string $key): string
    {
        return self::username($key).'@example.test';
    }
}
