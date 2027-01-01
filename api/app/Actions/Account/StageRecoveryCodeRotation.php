<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class StageRecoveryCodeRotation
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly RecoveryCodeRotation $rotation,
    ) {}

    /** @return array{candidate_id: string, codes: list<string>, expires_at: string} */
    public function execute(Request $request, User $user): array
    {
        $candidate = DB::transaction(function () use ($request, $user): array {
            AccessMutationLock::acquire();
            $locked = $this->portal->lockAuthorizedUser($request, $user);
            $this->portal->requireActiveAuthenticator($request, $locked);

            return $this->rotation->stage($request, $locked);
        });
        // The short-lived, session-bound candidate is the scoped continuation
        // of this proof. It cannot authorize any other sensitive operation.
        $request->session()->forget('auth.password_confirmed_at');

        return $candidate;
    }
}
