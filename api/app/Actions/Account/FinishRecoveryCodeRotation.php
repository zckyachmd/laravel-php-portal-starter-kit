<?php

namespace App\Actions\Account;

use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use App\Services\Notifications\AccountNoticeRecorder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Laravel\Fortify\Events\RecoveryCodesGenerated;

final class FinishRecoveryCodeRotation
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly RecoveryCodeRotation $rotation,
        private readonly AccountNoticeRecorder $notices,
    ) {}

    public function execute(Request $request, User $user, string $id): void
    {
        DB::transaction(function () use ($request, $user, $id): void {
            AccessMutationLock::acquire();
            $locked = $this->portal->lockAuthorizedUser($request, $user);
            $this->portal->requireActiveAuthenticator($request, $locked);
            $this->rotation->finish($request, $locked, $id);
            $this->notices->record($locked, AccountNoticeType::RecoveryCodesReplaced);
            $user->refresh();
        });
        RecoveryCodesGenerated::dispatch($user);
        $request->session()->forget('auth.password_confirmed_at');
        $request->session()->regenerate(true);
    }
}
