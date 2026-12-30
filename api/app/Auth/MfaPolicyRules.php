<?php

namespace App\Auth;

use App\Installation\InstallationProfile;
use App\Installation\TeamMembershipDirectory;
use App\Installation\TeamsMode;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

/**
 * @phpstan-type Rule array{kind: 'app_role'|'team'|'team_role', app_role_id: ?string, team_id: ?string, team_role_id: ?string}
 * @phpstan-type Target array{kind: 'app_role'|'team'|'team_role', app_role_id: ?string, team_id: ?string, team_role_id: ?string, label: string, team_label: ?string}
 */
final class MfaPolicyRules
{
    public function __construct(private readonly InstallationProfile $profile, private readonly TeamMembershipDirectory $memberships) {}

    /** @return list<Rule> */
    public function rules(): array
    {
        return $this->decodeRows(DB::table('portal_mfa_rules')->useWritePdo()->orderBy('target_key')->limit(101)->get());
    }

    public function teamsMode(): TeamsMode
    {
        return $this->profile->verifyMarker();
    }

    /** @param Collection<int, \stdClass> $rows
     * @return list<Rule>
     */
    private function decodeRows(Collection $rows): array
    {
        $mode = $this->profile->verifyMarker();
        abort_if($rows->count() > 100, 503, 'MFA policy is unavailable.');
        $rules = [];
        foreach ($rows as $row) {
            $kind = $row->kind;
            abort_unless(in_array($kind, ['app_role', 'team', 'team_role'], true), 503, 'MFA policy is unavailable.');
            $rule = [
                'kind' => $kind,
                'app_role_id' => $row->app_role_id === null ? null : (string) $row->app_role_id,
                'team_id' => $row->team_id === null ? null : (string) $row->team_id,
                'team_role_id' => $row->team_role_id === null ? null : (string) $row->team_role_id,
            ];
            abort_unless($this->validShape($rule, $mode) && $row->target_key === $this->key($rule), 503, 'MFA policy is unavailable.');
            $rules[] = $rule;
        }

        return $rules;
    }

    public function requires(?User $user): bool
    {
        [$global, $rules] = $this->policySnapshot();
        if ($global) {
            return true;
        }
        if ($rules === [] || $user === null) {
            return false;
        }

        $ids = array_values(array_filter(array_column($rules, 'app_role_id')));
        if ($ids !== [] && $user->roles()->useWritePdo()->where('guard_name', 'web')->whereKey($ids)->exists()) {
            return true;
        }
        $teamMemberships = [];
        foreach ($rules as $rule) {
            if ($rule['team_id'] === null) {
                continue;
            }
            $team = $rule['team_id'];
            if (! array_key_exists($team, $teamMemberships)) {
                $teamMemberships[$team] = $this->memberships->findActive((int) $user->getKey(), $team);
            }
            $membership = $teamMemberships[$team];
            if ($membership !== null && ($rule['kind'] === 'team' || in_array($rule['team_role_id'], $membership['role_ids'], true))) {
                return true;
            }
        }

        return false;
    }

    /** Evaluate the prospective exact selected roles without granting them.
     * @param  list<string>  $roleIds
     */
    public function requiresTargets(?string $teamId, array $roleIds): bool
    {
        [$global, $rules] = $this->policySnapshot();
        if ($global) {
            return true;
        }
        foreach ($rules as $rule) {
            if ($teamId === null && $rule['kind'] === 'app_role' && in_array($rule['app_role_id'], $roleIds, true)) {
                return true;
            }
            if ($teamId !== null && $rule['team_id'] === $teamId
                && ($rule['kind'] === 'team' || in_array($rule['team_role_id'], $roleIds, true))) {
                return true;
            }
        }

        return false;
    }

    /** @return array{bool,list<Rule>} */
    private function policySnapshot(): array
    {
        // Read the global rule and target rows in one database snapshot. A
        // concurrent policy replacement cannot combine a former global value
        // with a different revision of target rules.
        $rows = DB::table('settings as policy')->useWritePdo()
            ->leftJoin('portal_mfa_rules as rule', fn ($join) => $join->where('policy.group', 'authentication'))
            ->where('policy.group', 'authentication')->where('policy.name', 'force_mfa')->orderBy('rule.target_key')->limit(101)
            ->get(['policy.payload', 'rule.id', 'rule.kind', 'rule.target_key', 'rule.app_role_id', 'rule.team_id', 'rule.team_role_id']);
        $first = $rows->first();
        abort_unless($first !== null && $rows->count() <= 100, 503, 'MFA policy is unavailable.');
        $global = json_decode((string) $first->payload, true);
        abort_unless(is_bool($global), 503, 'MFA policy is unavailable.');
        $rules = $this->decodeRows($rows->filter(fn (\stdClass $row): bool => $row->id !== null)->values());

        return [$global, $rules];
    }

    /** @return list<Target> */
    public function targets(): array
    {
        $mode = $this->profile->verify();
        $roles = Role::query()->useWritePdo()->where('guard_name', 'web')->whereNotExists(fn ($query) => $query->selectRaw('1')->from('app_role_definitions')->whereColumn('app_role_definitions.role_id', 'roles.id')->whereNotNull('app_role_definitions.archived_at'))->orderBy('name')->orderBy('id')->limit(501)->get(['id', 'name']);
        abort_if($roles->count() > 500, 503, 'MFA target catalog requires scoped search.');
        $targets = [];
        foreach ($roles as $role) {
            $targets[] = ['kind' => 'app_role', 'app_role_id' => (string) $role->getKey(), 'team_id' => null, 'team_role_id' => null, 'label' => $role->name, 'team_label' => null];
        }
        if ($mode === TeamsMode::TeamWorkspace) {
            $teams = DB::table('teams')->useWritePdo()->where('active', true)->orderBy('name')->orderBy('id')->limit(501)->get(['id', 'name']);
            abort_if($teams->count() > 500, 503, 'MFA target catalog requires scoped search.');
            foreach ($teams as $team) {
                $targets[] = ['kind' => 'team', 'app_role_id' => null, 'team_id' => (string) $team->id, 'team_role_id' => null, 'label' => (string) $team->name, 'team_label' => null];
            }
            $teamRoles = DB::table('team_roles')->useWritePdo()->join('teams', 'teams.id', '=', 'team_roles.team_id')
                ->where('teams.active', true)->where('team_roles.active', true)->orderBy('teams.name')->orderBy('team_roles.name')->orderBy('team_roles.id')
                ->limit(501)->get(['team_roles.id', 'team_roles.team_id', 'team_roles.name', 'teams.name as team_name']);
            abort_if($teamRoles->count() > 500, 503, 'MFA target catalog requires scoped search.');
            foreach ($teamRoles as $role) {
                $targets[] = ['kind' => 'team_role', 'app_role_id' => null, 'team_id' => (string) $role->team_id, 'team_role_id' => (string) $role->id, 'label' => (string) $role->name, 'team_label' => (string) $role->team_name];
            }
        }

        return $targets;
    }

    /** @param list<Rule> $rules
     * @param  list<Rule>  $previous
     * @return list<Rule>
     */
    public function validateSelection(array $rules, array $previous): array
    {
        $mode = $this->profile->verify();
        $available = [];
        foreach ($this->targets() as $target) {
            $available[$this->key($target)] = true;
        }
        // Previously stored inactive targets may be retained or removed, but never newly selected.
        foreach ($previous as $rule) {
            $available[$this->key($rule)] = true;
        }
        $normalized = [];
        foreach ($rules as $rule) {
            if (! $this->validShape($rule, $mode)) {
                throw ValidationException::withMessages(['rules' => ['Select an eligible MFA target.']]);
            }
            $key = $this->key($rule);
            if (! isset($available[$key]) || isset($normalized[$key])) {
                throw ValidationException::withMessages(['rules' => ['Select a unique eligible MFA target.']]);
            }
            $normalized[$key] = [
                'kind' => $rule['kind'], 'app_role_id' => $rule['app_role_id'],
                'team_id' => $rule['team_id'], 'team_role_id' => $rule['team_role_id'],
            ];
        }
        ksort($normalized, SORT_STRING);

        return array_values($normalized);
    }

    /** @param list<Rule> $previous
     * @param  list<Rule>  $next
     */
    public function replace(User $actor, array $previous, array $next, int $version): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'MFA rule update requires a transaction.');
        $oldKeys = [];
        foreach ($previous as $rule) {
            $oldKeys[$this->key($rule)] = true;
        }
        $newKeys = [];
        $timestamp = now();
        foreach ($next as $rule) {
            $key = $this->key($rule);
            $newKeys[$key] = true;
            if (! isset($oldKeys[$key])) {
                DB::table('portal_mfa_rules')->insert(['id' => (string) Str::uuid7(), 'target_key' => $key, ...$rule, 'created_at' => $timestamp, 'updated_at' => $timestamp]);
            }
        }
        $removed = array_keys(array_diff_key($oldKeys, $newKeys));
        if ($removed !== []) {
            DB::table('portal_mfa_rules')->whereIn('target_key', $removed)->delete();
        }
        DB::table('portal_mfa_rule_changes')->insert([
            'actor_user_id' => $actor->getKey(),
            'previous_rules' => json_encode($previous, JSON_THROW_ON_ERROR),
            'rules' => json_encode($next, JSON_THROW_ON_ERROR),
            'version' => $version,
            'created_at' => $timestamp,
        ]);
    }

    /** @param Rule $rule */
    private function validShape(array $rule, TeamsMode $mode): bool
    {
        return match ($rule['kind']) {
            'app_role' => $rule['app_role_id'] !== null && preg_match('/\A[1-9][0-9]{0,18}\z/', $rule['app_role_id']) === 1 && $rule['team_id'] === null && $rule['team_role_id'] === null,
            'team' => $mode === TeamsMode::TeamWorkspace && $rule['app_role_id'] === null && $rule['team_id'] !== null && Str::isUuid($rule['team_id']) && $rule['team_role_id'] === null,
            'team_role' => $mode === TeamsMode::TeamWorkspace && $rule['app_role_id'] === null && $rule['team_id'] !== null && Str::isUuid($rule['team_id']) && $rule['team_role_id'] !== null && Str::isUuid($rule['team_role_id']),
        };
    }

    /** @param Rule $rule */
    private function key(array $rule): string
    {
        return match ($rule['kind']) {
            'app_role' => 'app_role:'.$rule['app_role_id'],
            'team' => 'team:'.$rule['team_id'],
            'team_role' => 'team_role:'.$rule['team_id'].':'.$rule['team_role_id'],
        };
    }
}
