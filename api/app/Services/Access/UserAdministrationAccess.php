<?php

namespace App\Services\Access;

use App\Models\User;
use App\Services\Auth\PasskeyAvailability;
use App\Services\Auth\PortalSession;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class UserAdministrationAccess
{
    public function __construct(private readonly PortalSession $portal) {}

    public function actor(Request $request, ?string $permission = null): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        $permissions = $this->portal->grantedCapabilities($actor);
        abort_unless(in_array('users.view', $permissions, true) && ($permission === null || in_array($permission, $permissions, true)), 403);

        return $actor;
    }

    public function protectedAccounts(array $ids): array
    {
        return DB::table('model_has_roles as assignment')->useWritePdo()
            ->join('roles', 'roles.id', '=', 'assignment.role_id')
            ->whereIn('assignment.model_id', $ids)->where('assignment.model_type', User::class)
            ->whereNotNull('roles.name_key')->whereNotNull('roles.system_kind')->whereNull('roles.archived_at')
            ->distinct()->pluck('assignment.model_id')->mapWithKeys(fn ($id) => [(string) $id => true])->all();
    }

    public function hasAccountAuthority(User $actor, User $target, ?array $protected = null): bool
    {
        if (array_diff($this->portal->grantedCapabilities($target), $this->portal->grantedCapabilities($actor)) !== []) {
            return false;
        }
        $protected ??= $this->protectedAccounts([$actor->getKey(), $target->getKey()]);

        return ! isset($protected[(string) $target->getKey()]) || isset($protected[(string) $actor->getKey()]);
    }

    /** @return array{can_reset_totp:bool,can_remove_passkeys:bool} */
    public function securityEligibility(User $target): array
    {
        $totp = $this->portal->hasConfirmedFactor($target);
        $passkeys = $target->getAttribute('passkeys_count') ?? $target->passkeys()->count();
        $pending = filled($target->two_factor_enrollment_owner) || $target->two_factor_enrollment_verified_at !== null;

        return [
            'can_reset_totp' => ! $pending && $totp && $passkeys > 0 && app(PasskeyAvailability::class)->enabled(),
            'can_remove_passkeys' => ! $pending && $totp && $passkeys > 0 && filled($target->getAuthPassword()),
        ];
    }

    /** @return array{can_manage:bool,can_assign:bool,can_reset_totp:bool,can_remove_passkeys:bool} */
    public function accountActions(User $actor, ?User $target, array $actions, ?array $protected = null): array
    {
        $authority = $target !== null && ! $actor->is($target)
            && ($actions['can_manage'] || $actions['can_assign'] || $actions['can_recover_security'])
            && $this->hasAccountAuthority($actor, $target, $protected);
        $security = ['can_reset_totp' => false, 'can_remove_passkeys' => false];
        if ($authority && $actions['can_recover_security'] && $target->isActive() && $target->hasVerifiedEmail()) {
            $protected ??= $this->protectedAccounts([$target->getKey()]);
            if (! isset($protected[(string) $target->getKey()])) {
                $security = $this->securityEligibility($target);
            }
        }

        return ['can_manage' => $actions['can_manage'] && $authority, 'can_assign' => $actions['can_assign'] && $authority, ...$security];
    }

    /** @return array{can_manage:bool,can_assign:bool,can_recover_security:bool} */
    public function actions(User $actor): array
    {
        $permissions = $this->portal->grantedCapabilities($actor);

        return ['can_manage' => in_array('users.manage', $permissions, true), 'can_assign' => in_array('users.assign', $permissions, true), 'can_recover_security' => in_array('users.security.recover', $permissions, true) && filled($actor->getAuthPassword())];
    }
}
