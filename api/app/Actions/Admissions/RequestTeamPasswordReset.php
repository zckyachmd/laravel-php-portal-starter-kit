<?php

namespace App\Actions\Admissions;

use App\Enums\Mail\MailDeliverySource;
use App\Jobs\SendTeamPasswordResetAssistance;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Access\TeamResetAssistanceAccess;
use App\Services\Auth\PortalSession;
use App\Services\Mail\MailDeliveryLedger;
use App\Services\Mail\TransactionalMail;
use App\Services\Settings\AccessSettings;
use App\Services\Teams\TeamMembershipService;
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
        app(TransactionalMail::class)->ensureAvailable();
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
            $intent = app(MailDeliveryLedger::class)->queue(MailDeliverySource::AssistedReset, [
                ['kind' => 'to', 'address' => $target->email],
            ], $teamId, (string) $target->getKey(), sourceGeneration: $policy['recovery_epoch'], requestedAt: now());
            SendTeamPasswordResetAssistance::dispatch(
                $teamId, (string) $actor->getKey(), (string) $target->getKey(),
                $this->portal->credentialFingerprint($actor), $this->portal->credentialFingerprint($target), $policy['recovery_epoch'], (int) $actor->access_revision, (int) $target->access_revision, $intent,
            )->afterCommit();
        });
        $request->session()->forget('auth.password_confirmed_at');
    }
}
