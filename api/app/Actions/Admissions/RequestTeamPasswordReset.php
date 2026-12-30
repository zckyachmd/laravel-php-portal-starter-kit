<?php

namespace App\Actions\Admissions;

use App\Access\AccessMutationLock;
use App\Access\AdmissionAccess;
use App\Access\TeamResetAssistanceAccess;
use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Jobs\SendTeamPasswordResetAssistance;
use App\Models\User;
use App\Teams\TeamMembershipService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class RequestTeamPasswordReset
{
    public function __construct(
        private readonly AdmissionAccess $admission,
        private readonly TeamResetAssistanceAccess $access,
        private readonly TeamMembershipService $membership,
        private readonly PortalSession $portal,
        private readonly AccessSettings $settings,
    ) {}

    public function __invoke(Request $request, string $teamId, string $userId): void
    {
        abort_if(app()->environment('production') && config('queue.default') === 'sync', 503, 'Password recovery is temporarily unavailable.');
        DB::transaction(function () use ($request, $teamId, $userId): void {
            AccessMutationLock::acquire();
            $actor = $this->admission->actor($request, manager: true, lock: true);
            $this->admission->freshProof($request);
            $team = $this->admission->team($teamId, lock: true);
            abort_unless($team !== null, 404);
            $target = User::query()->whereKey($userId)->lockForUpdate()->firstOrFail();
            $this->access->authorize($actor, $target, $team);
            $policy = $this->settings->current(lock: true);
            abort_unless($policy['forgot_password_enabled'] && $policy['reset_email_enabled'], 403, 'Password recovery is unavailable.');
            $this->membership->recordChangeLocked($team, $actor, 'member.reset_email_queued', (string) $target->getKey());
            SendTeamPasswordResetAssistance::dispatch(
                $teamId, (string) $actor->getKey(), (string) $target->getKey(),
                $this->portal->credentialFingerprint($actor), $this->portal->credentialFingerprint($target), $policy['recovery_epoch'], (int) $actor->access_revision, (int) $target->access_revision,
            )->afterCommit();
        });
        $request->session()->forget('auth.password_confirmed_at');
    }
}
