<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class CancelRecoveryCodeRotation
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly RecoveryCodeRotation $rotation,
    ) {}

    public function execute(Request $request, User $user, string $id): void
    {
        DB::transaction(function () use ($request, $user, $id): void {
            AccessMutationLock::acquire();
            $locked = $this->portal->lockAuthorizedUser($request, $user);
            $this->rotation->cancel($request, $locked, $id);
        });
    }
}
