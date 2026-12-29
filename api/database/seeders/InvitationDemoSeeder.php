<?php

namespace Database\Seeders;

use App\Access\AccessMutationLock;
use App\Access\AdmissionAccess;
use App\Access\AppAdminInvariant;
use App\Access\AppRoleDirectory;
use App\Access\JoinCodeEligibility;
use App\Auth\AccessSettings;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamRole;
use App\Models\User;
use App\Teams\TeamAccess;
use App\Teams\TeamMembershipService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Ramsey\Uuid\Uuid;
use RuntimeException;
use Spatie\Permission\Models\Role;

final class InvitationDemoSeeder extends Seeder
{
    private const MANAGEMENT_MARKER = 'Management demo fixture v1; synthetic data.';

    private const MARKER = 'Invitation demo fixture v1; synthetic data.';

    private const NEW_EMAIL = 'invitation-demo-new@example.test';

    public function run(): void
    {
        $this->assertLocalTarget();
        $teams = app(InstallationProfile::class)->verify() === TeamsMode::TeamWorkspace;
        DB::beginTransaction();
        try {
            AccessMutationLock::acquire();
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
        $this->command?->info($created ? 'Synthetic invitation fixture created. Rotate a pending offer in the portal to receive a fresh code.' : 'Existing synthetic invitation fixture verified; nothing changed.');
    }

    private function assertLocalTarget(): void
    {
        if (! app()->environment('local', 'testing') || ! app()->runningInConsole()) {
            throw new RuntimeException('Invitation demo seeding is local/testing only.');
        }
        $connection = DB::connection();
        $name = $connection->getDatabaseName();
        if (getenv('PORTAL_INVITATION_DEMO_DATABASE') !== $name || $name === '') {
            throw new RuntimeException('Confirm the exact intended synthetic database via PORTAL_INVITATION_DEMO_DATABASE.');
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

    private function requireFixture(bool $condition): void
    {
        if (! $condition) {
            throw new RuntimeException('Synthetic invitation fixture prerequisite or reserved identifier collision. Nothing was modified.');
        }
    }

    private function id(string $key): string
    {
        return Uuid::uuid5(Uuid::NAMESPACE_URL, 'portal-starter-kit/invitation-demo-v1/'.$key)->toString();
    }

    private function seedLocked(bool $teams): bool
    {
        $policy = app(AccessSettings::class)->current(lock: true);
        $this->requireFixture($policy['invitation_enabled']);
        $ids = DB::table('model_has_roles')->join('app_role_definitions', 'app_role_definitions.role_id', '=', 'model_has_roles.role_id')
            ->where('system_kind', 'super_admin')->whereNull('archived_at')->where('model_type', User::class)->pluck('model_id');
        $this->requireFixture($ids->count() === 1 && AppAdminInvariant::before()['protected'] === 1);
        $actor = User::query()->whereKey($ids->sole())->lockForUpdate()->firstOrFail();
        $this->requireFixture($actor->hasAllPermissions(['admin.console.enter', 'users.view', 'users.invitations.manage', 'users.invitations.provision']));
        $accounts = [];
        foreach (['raka' => 'Raka Pratama', 'ayu' => 'Ayu Prasetya', 'nadia' => 'Nadia Arini', 'maya' => 'Maya Putri', 'dimas' => 'Dimas Hartono'] as $key => $name) {
            $username = 'management-demo-'.$key;
            $user = User::query()->where('username', $username)->first();
            $this->requireFixture($user !== null && $user->name === $name && $user->email === $username.'@example.test' && $user->isActive() && $user->hasVerifiedEmail() && ! $user->permissions()->exists());
            $this->requireFixture($user->roles()->pluck('name')->all() === (in_array($key, ['maya', 'dimas'], true) ? ['Demo Directory Viewer'] : []));
            $accounts[$key] = $user;
        }
        $appRole = Role::query()->where('name', 'Demo Directory Viewer')->where('guard_name', 'web')->firstOrFail();
        $definition = app(AppRoleDirectory::class)->show((string) $appRole->getKey());
        $this->requireFixture($definition['description'] === self::MANAGEMENT_MARKER && ! $definition['protected'] && ! $definition['archived'] && $definition['permissions'] === ['admin.console.enter', 'modules.view'] && $definition['assigned_users'] === 2);
        $access = app(AdmissionAccess::class);
        $access->authorizeManager($actor, null, true);
        $app = $access->role($actor, null, (string) $appRole->getKey(), invitation: true);
        $offers = [
            'app-pending' => [$accounts['raka'], 'pending'],
            'app-accepted' => [$accounts['maya'], 'accepted'],
            'app-revoked' => [$accounts['ayu'], 'revoked'],
            'app-expired' => [$accounts['nadia'], 'expired'],
            'app-new-account' => [null, 'pending'],
        ];
        $team = null;
        $teamRole = null;
        $teamOffers = [];
        $joinStates = [];
        if ($teams) {
            $team = Team::query()->where('name', 'Demo Operations')->firstOrFail();
            $this->requireFixture($team->description === self::MANAGEMENT_MARKER && $team->active && ! $team->access_requests_open);
            $teamRole = TeamRole::query()->where('team_id', $team->getKey())->where('name', 'Demo Participant')->firstOrFail();
            $this->requireFixture($teamRole->description === self::MANAGEMENT_MARKER && $teamRole->active);
            $teamAccess = app(TeamAccess::class);
            $access->authorizeManager($actor, $team, true);
            $this->requireFixture($teamAccess->canManageJoinCodes($actor, $team));
            $teamDefinition = $access->role($actor, $team, (string) $teamRole->getKey(), invitation: true);
            $this->requireFixture($teamDefinition['permissions'] === ['team.members.view']);
            $teamAccess->assertRoleGrant($actor, $team, $teamDefinition['permissions'], TeamAccess::JOIN_CODES);
            $members = DB::table('team_memberships')->where('team_id', $team->getKey())->get();
            $this->requireFixture($members->count() === 3 && $members->where('active', false)->isEmpty());
            foreach (['raka', 'ayu', 'nadia'] as $key) {
                $member = $members->first(fn ($row) => (string) $row->user_id === (string) $accounts[$key]->getKey());
                $this->requireFixture($member !== null && (bool) $member->team_admin === ($key === 'raka'));
                $this->requireFixture(DB::table('team_role_assignments')->where('membership_id', $member->id)->pluck('team_role_id')->all() === ($key === 'raka' ? [] : [(string) $teamRole->getKey()]));
            }
            $teamOffers = [
                'team-pending' => [$accounts['dimas'], 'pending'],
                'team-accepted' => [$accounts['nadia'], 'accepted'],
                'team-revoked' => [$accounts['maya'], 'revoked'],
                'team-expired' => [$accounts['dimas'], 'expired'],
            ];
            $joinStates = ['active', 'exhausted', 'revoked', 'expired'];
        }
        $allOffers = [...$offers, ...$teamOffers];
        $existing = DB::table('portal_invitations')->whereIn('id', array_map($this->id(...), array_keys($allOffers)))->get()->keyBy('id');
        $existingJoin = $teams ? DB::table('portal_team_join_codes')->whereIn('id', array_map(fn ($s) => $this->id('join-'.$s), $joinStates))->get()->keyBy('id') : collect();
        if ($existing->isNotEmpty() || $existingJoin->isNotEmpty()) {
            $this->requireFixture($existing->count() === count($allOffers) && $existingJoin->count() === count($joinStates));
            foreach ($allOffers as $key => [$user, $state]) {
                $row = $existing->get($this->id($key));
                $isTeam = str_starts_with($key, 'team-');
                $this->requireFixture($row !== null && $row->recipient_email === ($user?->email ?? self::NEW_EMAIL) && (string) $row->recipient_user_id === (string) $user?->getKey()
                    && (string) $row->issuer_user_id === (string) $actor->getKey() && $row->scope === ($isTeam ? 'team' : 'app')
                    && (string) $row->team_id === ($isTeam ? (string) $team->getKey() : '')
                    && (string) ($isTeam ? $row->team_role_id : $row->app_role_id) === (string) ($isTeam ? $teamRole->getKey() : $appRole->getKey())
                    && DB::table('portal_admission_events')->where('id', $this->id($key.'-issued'))->where('resource_id', $row->id)->where('action', 'issued')->exists());
            }
            foreach ($joinStates as $state) {
                $row = $existingJoin->get($this->id('join-'.$state));
                $this->requireFixture($row !== null && $row->name === 'Demo Join Code • '.ucfirst($state) && (string) $row->team_id === (string) $team->getKey() && (string) $row->team_role_id === (string) $teamRole->getKey() && (string) $row->issuer_user_id === (string) $actor->getKey()
                    && DB::table('team_events')->where('team_id', $team->getKey())->where('target_id', $row->id)->where('action', 'join_code.issued')->exists());
            }

            return false;
        }
        $this->requireFixture(! User::query()->whereRaw('lower(email) = ?', [self::NEW_EMAIL])->exists());
        foreach ($allOffers as $key => [$user, $state]) {
            $isTeam = str_starts_with($key, 'team-');
            $targetTeam = $isTeam ? $team : null;
            $roleId = (string) ($isTeam ? $teamRole->getKey() : $appRole->getKey());
            $role = $isTeam ? $teamDefinition : $app;
            $email = $user?->email ?? self::NEW_EMAIL;
            if ($state !== 'accepted' && $user !== null) {
                $access->eligible($user, $targetTeam, $role['permissions'], $roleId, allowTeamOnly: $isTeam);
            }
            $this->requireFixture($state !== 'pending' || ! DB::table('portal_invitations')->where('scope', $isTeam ? 'team' : 'app')->where('team_id', $targetTeam?->getKey())->where('recipient_email', $email)->where('state', 'pending')->where('expires_at', '>', now())->exists());
            $created = $state === 'pending' ? now()->subHour() : now()->subDays(4);
            $resolved = in_array($state, ['accepted', 'revoked'], true) ? now()->subDays(3) : null;
            $id = $this->id($key);
            DB::table('portal_invitations')->insert([
                'id' => $id, 'scope' => $isTeam ? 'team' : 'app', 'team_id' => $targetTeam?->getKey(), ...($isTeam ? ['issuer_workspace' => false] : []),
                'app_role_id' => $isTeam ? null : $roleId, 'team_role_id' => $isTeam ? $roleId : null,
                'issuer_user_id' => $actor->getKey(), 'recipient_user_id' => $user?->getKey(), 'recipient_email' => $email, 'recipient_kind' => $user === null ? 'new_account' : 'registered',
                'token_digest' => hash('sha256', random_bytes(32)), 'state' => $state === 'expired' ? 'pending' : $state,
                'delivery_method' => 'manual_code', 'delivery_state' => 'not_sent', 'invitation_epoch' => $policy['invitation_epoch'],
                'version' => $resolved === null ? 1 : 2, 'generation' => 1, 'role_version' => $role['version'],
                'created_at' => $created, 'updated_at' => $resolved ?? $created, 'expires_at' => $state === 'expired' ? now()->subDay() : ($resolved === null ? now()->addDays(3) : now()->subDays(2)),
                'resolved_at' => $resolved, 'accepted_at' => $state === 'accepted' ? $resolved : null, 'resolution_reason' => $state === 'revoked' ? self::MARKER : null,
            ]);
            DB::table('portal_admission_events')->insert([
                'id' => $this->id($key.'-issued'), 'resource' => 'invitation', 'resource_id' => $id, 'actor_user_id' => $actor->getKey(), 'action' => 'issued', 'version' => 1, 'created_at' => $created,
            ]);
            if ($resolved !== null) {
                DB::table('portal_admission_events')->insert([
                    'id' => $this->id($key.'-resolved'), 'resource' => 'invitation', 'resource_id' => $id, 'actor_user_id' => $state === 'accepted' ? $user->getKey() : $actor->getKey(), 'action' => $state, 'version' => 2, 'created_at' => $resolved,
                ]);
            }
        }
        if ($teams) {
            $this->seedJoinCodes($actor, $team, $teamRole, $accounts, $policy['invitation_epoch'], $joinStates);
        }

        return true;
    }

    private function seedJoinCodes(User $actor, Team $team, TeamRole $role, array $accounts, int $epoch, array $states): void
    {
        $service = app(TeamMembershipService::class);
        foreach ($states as $state) {
            $id = $this->id('join-'.$state);
            $name = 'Demo Join Code • '.ucfirst($state);
            $this->requireFixture(! DB::table('portal_team_join_codes')->where('team_id', $team->getKey())->where('name', $name)->exists());
            $emails = $state === 'exhausted' ? [$accounts['ayu']->email, $accounts['nadia']->email] : [$accounts['dimas']->email, self::NEW_EMAIL];
            $rule = app(JoinCodeEligibility::class)->normalize(['match' => 'any', 'conditions' => array_map(fn ($email) => ['type' => 'exact_email', 'value' => $email], $emails), 'groups' => []], 2);
            $created = $state === 'active' ? now()->subHour() : now()->subDays(4);
            DB::table('portal_team_join_codes')->insert([
                'id' => $id, 'team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'issuer_user_id' => $actor->getKey(),
                'issuer_workspace' => false, 'issuer_revision' => $actor->access_revision, 'role_definition_version' => $role->definition_version, 'invitation_epoch' => $epoch,
                'name' => $name, 'eligibility' => json_encode($rule, JSON_THROW_ON_ERROR), 'token_digest' => hash('sha256', random_bytes(32)),
                'generation' => 1, 'version' => $state === 'revoked' ? 2 : 1, 'join_limit' => 2, 'used_count' => $state === 'exhausted' ? 2 : 0,
                'expires_at' => $state === 'expired' ? now()->subDay() : now()->addDays(2), 'revoked_at' => $state === 'revoked' ? now()->subDays(3) : null,
                'revocation_reason' => $state === 'revoked' ? self::MARKER : null, 'created_at' => $created, 'updated_at' => now(),
            ]);
            $service->recordChangeLocked($team, $actor, 'join_code.issued', $id, ['role_id' => (string) $role->getKey(), 'join_limit' => 2, 'fixture' => self::MARKER]);
            if ($state === 'exhausted') {
                foreach (['ayu', 'nadia'] as $key) {
                    $member = DB::table('team_memberships')->where('team_id', $team->getKey())->where('user_id', $accounts[$key]->getKey())->sole();
                    DB::table('portal_team_join_redemptions')->insert(['id' => $this->id('join-exhausted-'.$key), 'join_code_id' => $id, 'user_id' => $accounts[$key]->getKey(), 'generation' => 1, 'redeemed_at' => now()->subDays(3)]);
                    $service->recordChangeLocked($team, $accounts[$key], 'join_code.redeemed', (string) $member->id, ['join_code_id' => $id, 'role_id' => (string) $role->getKey(), 'issuer_user_id' => (string) $actor->getKey(), 'fixture' => self::MARKER]);
                }
            }
            if ($state === 'revoked') {
                $service->recordChangeLocked($team, $actor, 'join_code.revoked', $id, ['reason_recorded' => true, 'fixture' => self::MARKER]);
            }
        }
    }
}
