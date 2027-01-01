<?php

namespace App\Actions\Roles;

use App\Models\User;
use App\Services\Access\AccessRequestService;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\AppRoleDirectory;
use App\Services\Access\InvitationService;
use App\Services\Access\UserAdministrationMutation;
use App\Support\CanonicalNumericId;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class AssignUserAppRoles
{
    public function __construct(
        private readonly UserAdministrationMutation $mutations,
        private readonly AppRoleDirectory $roles,
    ) {}

    /** @param array{version:int,role_ids:list<string>} $validated */
    public function execute(Request $request, User $actor, string $id, array $validated): void
    {
        DB::transaction(function () use ($request, $actor, $id, $validated): void {
            [$lockedActor, $target] = $this->mutations->lockAuthorizedMutation($request, $actor, $id, $validated['version'], 'users.assign');
            $current = $target->roles()->pluck('roles.id')->map(fn ($role) => (string) $role)->all();
            $desired = $validated['role_ids'];
            foreach ($desired as $role) {
                CanonicalNumericId::parse($role);
            }
            $added = array_values(array_diff($desired, $current));
            $removed = array_values(array_diff($current, $desired));
            // A protected existing role must be retained. Ordinary role mutation never
            // assigns or removes that role, even if the caller asks for a full set.
            foreach ([...$added, ...$removed] as $role) {
                $this->roles->assignable($lockedActor, $role);
            }
            if ($added === [] && $removed === []) {
                return;
            }
            $before = AppAdminInvariant::before();
            foreach ($added as $role) {
                $this->roles->grantLocked($lockedActor, $target, $role);
            }
            app(InvitationService::class)->supersedeByDirectAssignmentLocked($lockedActor, $target, null, $added);
            foreach ($removed as $role) {
                $this->roles->removeLocked($lockedActor, $target, $role);
            }
            AppAdminInvariant::assertPreserved($before);
            $this->mutations->bumpRevisionLocked($target);
            if ($added !== []) {
                $target->unsetRelations();
                app(AccessRequestService::class)->supersedeByDirectAssignmentLocked($lockedActor, $target, null);
            }
        });
        $request->session()->forget('auth.password_confirmed_at');
    }
}
