<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class RevokeAccountSession
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly DatabaseSessions $sessions,
        private readonly RecoveryCodeRotation $rotation,
    ) {}

    public function execute(Request $request, User $user, string $id): void
    {
        abort_if(hash_equals($this->sessions->opaqueId($user, $request->session()->getId()), $id), 409, 'Use sign out to end the current session.');
        abort_unless(preg_match('/^[a-f0-9]{64}$/D', $id) === 1, 404);

        DB::transaction(function () use ($request, $user, $id): void {
            $locked = $this->portal->lockAuthorizedUser($request, $user);
            foreach ($this->sessions->activeFor($locked)->cursor() as $row) {
                if (hash_equals($this->sessions->opaqueId($locked, $row->id), $id)) {
                    abort_unless($this->sessions->activeFor($locked)->where('id', $row->id)->delete() === 1, 404);
                    $this->rotation->forgetSession($locked, $row->id);

                    return;
                }
            }
            abort(404);
        });
    }
}
