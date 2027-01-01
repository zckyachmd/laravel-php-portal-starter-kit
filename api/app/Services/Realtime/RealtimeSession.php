<?php

namespace App\Services\Realtime;

use App\Models\User;
use App\Services\Auth\PortalSession;
use Illuminate\Http\Request;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Auth;

final class RealtimeSession
{
    /** Recheck the existing database-backed credential session; never save the clone. */
    public static function admittedState(User $user, string $sessionId, PortalSession $portal): ?string
    {
        if (! $user->isActive() || ! $user->hasVerifiedEmail()) {
            return null;
        }
        $store = clone app('session')->driver();
        if (! $store instanceof Store) {
            return null;
        }
        $store->flush();
        $store->setId($sessionId);
        $store->start();
        if ((string) $store->get(Auth::guard('web')->getName()) !== (string) $user->getKey()) {
            return null;
        }
        $request = Request::create('/');
        $request->setLaravelSession($store);
        $state = $portal->stateForUser($request, $user);

        return in_array($state, ['authenticated', 'team_workspace'], true) ? $state : null;
    }
}
