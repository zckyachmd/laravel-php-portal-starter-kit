<?php

namespace App\Services\Auth;

use App\Access\RegistrationDefaultAccess;
use App\Auth\PasswordLifecycle;
use App\Auth\PortalSession;
use App\Chat\Admission\ChatSessionAccess;
use App\Services\Account\ProfileAvatar;
use App\Services\Exports\ExportFormat;
use Illuminate\Http\Request;

final class SessionDescriptor
{
    /**
     * Project the current session using the existing PortalSession checks. Its
     * state evaluation may invalidate stale proof; don't reuse an earlier state
     * as authorization or rearrange the checks and conditional lookups.
     *
     * @return array{state:string,user:array{id:string,name:string,username:string,email:string,email_verified:bool,access_revision:int,avatar_revision:?string}|null,capabilities:list<string>,mfa_required:bool,password_change_reason?:string,default_access_pending?:true,export_formats?:list<string>,chat_access?:array{application:bool,teams:list<string>,settings:bool}}
     */
    public function describe(Request $request, PortalSession $portal): array
    {
        $state = $portal->state($request);
        $user = $portal->user();
        $reason = $state === 'password_change_required' && $user ? app(PasswordLifecycle::class)->reason($user) : null;
        abort_if($state === 'password_change_required' && $reason === null, 409);

        $chatAccess = $user === null ? null : app(ChatSessionAccess::class)->forUser($user, $state);

        return [
            ...($chatAccess === null ? [] : ['chat_access' => $chatAccess]),
            ...($reason === null ? [] : ['password_change_reason' => $reason]),
            'state' => $state,
            ...($state === 'access_required' && $user !== null && app(RegistrationDefaultAccess::class)->pending($user) ? ['default_access_pending' => true] : []),
            'user' => $user ? [
                'id' => (string) $user->getKey(),
                'name' => $user->name,
                'username' => $user->username,
                'email' => $user->email,
                'email_verified' => $user->hasVerifiedEmail(),
                'access_revision' => (int) $user->access_revision,
                'avatar_revision' => in_array($state, ['authenticated', 'team_workspace'], true) ? app(ProfileAvatar::class)->savedRevision($user) : null,
            ] : null,
            ...(in_array($state, ['authenticated', 'team_workspace'], true) ? ['export_formats' => ExportFormat::supported()] : []),
            'capabilities' => $portal->capabilities($request),
            'mfa_required' => $portal->mfaRequired(),
        ];
    }
}
