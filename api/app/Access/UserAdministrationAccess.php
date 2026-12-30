<?php

namespace App\Access;

use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Http\Request;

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
}
