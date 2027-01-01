<?php

namespace App\Actions\Roles;

use App\Models\User;
use App\Queries\Roles\AppRoleQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppRoleAccess;
use App\Services\Access\AppRoleDirectory;
use App\Services\Auth\PortalSession;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** @phpstan-import-type AppRole from AppRoleQuery */
final class MutateAppRole
{
    public function __construct(private readonly PortalSession $portal, private readonly AppRoleAccess $access, private readonly AppRoleDirectory $roles) {}

    /** @param array{name:string,description:?string,permissions:list<string>,version:int} $input
     * @return AppRole
     */
    public function create(Request $request, User $actor, array $input): array
    {
        return $this->mutate($request, $actor, fn (User $locked): array => $this->roles->create($locked, $input['name'], $input['description'], $input['permissions']));
    }

    /** @param array{name:string,description:?string,permissions:list<string>,version:int} $input
     * @return AppRole
     */
    public function update(Request $request, User $actor, string $role, array $input): array
    {
        return $this->mutate($request, $actor, fn (User $locked): array => $this->roles->update($locked, $role, $input['version'], $input['name'], $input['description'], $input['permissions']));
    }

    /** @return AppRole */
    public function archive(Request $request, User $actor, string $role, int $version): array
    {
        return $this->mutate($request, $actor, fn (User $locked): array => $this->roles->archive($locked, $role, $version));
    }

    /** @return AppRole */
    public function restore(Request $request, User $actor, string $role, int $version): array
    {
        return $this->mutate($request, $actor, fn (User $locked): array => $this->roles->restore($locked, $role, $version));
    }

    /** @param callable(User):AppRole $action
     * @return AppRole
     */
    private function mutate(Request $request, User $actor, callable $action): array
    {
        $result = DB::transaction(function () use ($request, $actor, $action): array {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->access->actor($request, true);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');

            return $action($locked);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }
}
