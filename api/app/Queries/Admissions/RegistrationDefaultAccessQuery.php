<?php

namespace App\Queries\Admissions;

use App\Models\User;
use App\Services\Access\RegistrationDefaultSelection;
use App\Services\Auth\MfaPolicyRules;
use App\Services\Auth\PortalSession;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class RegistrationDefaultAccessQuery
{
    private const TARGET_LIMIT = 30;

    public function __construct(
        private readonly RegistrationDefaultSelection $selection,
        private readonly RuntimeSettings $runtime,
        private readonly MfaPolicyRules $mfa,
    ) {}

    /** @return array<string,mixed> */
    public function presentation(User $actor): array
    {
        $version = $this->runtime->revision('authentication')['version'];
        $policy = $this->selection->policy();
        $canManage = $this->selection->canManage($actor);
        $enabled = (bool) $policy->enabled;
        $selection = $enabled && $canManage ? $this->selection->validSelection($policy) : null;
        $snapshot = $enabled && $canManage ? $this->selection->decodeSnapshot($policy) : [];
        $roleIds = array_column($snapshot, 'id');
        $teamId = $policy->team_id === null ? null : (string) $policy->team_id;
        abort_unless($version === $this->runtime->revision('authentication')['version'], 409, 'Policy changed. Reload current settings.');

        return [
            'enabled' => $enabled,
            'version' => $version,
            'mode' => $this->selection->mode() ? 'team' : 'app',
            'can_manage' => $canManage,
            'stale' => $enabled && $canManage && $selection === null,
            'team_id' => $canManage ? $teamId : null,
            'team_name' => $selection !== null ? $selection['team']?->name : null,
            'roles' => array_map(fn (array $role): array => ['id' => $role['id'], 'name' => $role['name'], 'permissions' => $role['permissions']], $snapshot),
            'requires_mfa' => $selection !== null && $this->mfa->requiresTargets($teamId, $roleIds),
        ];
    }

    /** @return array{items:list<array{id:string,name:string,permissions:list<string>,requires_mfa:bool}>,truncated:bool} */
    public function targets(User $actor, ?string $teamId, string $search): array
    {
        abort_unless($this->selection->canManage($actor), 403);
        $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower(trim($search))).'%';
        if ($this->selection->mode() && $teamId === null) {
            $rows = DB::table('teams')->useWritePdo()->where('active', true)->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$like])->orderBy('name')->orderBy('id')->limit(self::TARGET_LIMIT + 1)->get(['id', 'name']);

            return ['items' => $rows->take(self::TARGET_LIMIT)->map(fn ($r): array => ['id' => (string) $r->id, 'name' => (string) $r->name, 'permissions' => [], 'requires_mfa' => $this->mfa->requiresTargets((string) $r->id, [])])->values()->all(), 'truncated' => $rows->count() > self::TARGET_LIMIT];
        }
        $team = $this->selection->team($teamId);
        if ($team === null) {
            $query = DB::table('roles as role')->useWritePdo()->whereNotNull('role.name_key')
                ->where('role.guard_name', 'web')->whereNull('role.archived_at')->whereNull('role.system_kind')
                ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('role_has_permissions as rp')->join('permissions as p', 'p.id', '=', 'rp.permission_id')->whereColumn('rp.role_id', 'role.id')->where('p.name', '<>', PortalSession::ENTRY_PERMISSION));
        } else {
            $query = DB::table('team_roles as role')->useWritePdo()->where('role.active', true)->where('role.team_id', $teamId)
                ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('team_role_permissions as p')->whereColumn('p.team_role_id', 'role.id')->whereNotIn('p.permission_key', RegistrationDefaultSelection::TEAM_PERMISSIONS));
        }
        $rows = $query->whereRaw("LOWER(role.name) LIKE ? ESCAPE '!'", [$like])->orderBy('role.name')->orderBy('role.id')->limit(self::TARGET_LIMIT + 1)->get(['role.id', 'role.name']);
        $items = [];
        foreach ($rows->take(self::TARGET_LIMIT) as $row) {
            try {
                // For the initial narrow catalog, app roles must independently
                // provide entry. Empty team roles are valid ordinary roles.
                $snapshot = $this->selection->snapshot($actor, $team, [(string) $row->id])[0];
            } catch (HttpExceptionInterface|ValidationException $error) {
                if ($error instanceof HttpExceptionInterface && $error->getStatusCode() >= 500) {
                    throw $error;
                }

                continue;
            }
            $items[] = ['id' => $snapshot['id'], 'name' => $snapshot['name'], 'permissions' => $snapshot['permissions'], 'requires_mfa' => $this->mfa->requiresTargets($teamId, [$snapshot['id']])];
        }

        return ['items' => $items, 'truncated' => $rows->count() > self::TARGET_LIMIT];
    }
}
