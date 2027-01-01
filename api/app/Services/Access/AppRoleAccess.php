<?php

namespace App\Services\Access;

use App\Models\User;
use App\Services\Auth\PortalSession;
use Illuminate\Http\Request;

final class AppRoleAccess
{
    public function __construct(private readonly PortalSession $portal) {}

    public function actor(Request $request, bool $manage = false): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        $capabilities = $this->portal->grantedCapabilities($actor);
        abort_unless(in_array('roles.view', $capabilities, true) && (! $manage || in_array('roles.manage', $capabilities, true)), 403);

        return $actor;
    }
}
