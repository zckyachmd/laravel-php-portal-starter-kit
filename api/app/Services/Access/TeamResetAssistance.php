<?php

namespace App\Services\Access;

use App\Actions\Admissions\RequestTeamPasswordReset;
use App\Models\User;
use App\Notifications\AssistedResetPassword;
use App\Services\Auth\PortalSession;
use App\Services\Mail\TransactionalMail;
use App\Services\Settings\AccessSettings;
use App\Services\Teams\TeamMembershipService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

final class TeamResetAssistance
{
    public function __construct(
        private readonly AdmissionAccess $admission,
        private readonly TeamResetAssistanceAccess $access,
        private readonly TeamMembershipService $membership,
        private readonly PortalSession $portal,
        private readonly AccessSettings $settings,
        private readonly RequestTeamPasswordReset $requestAction,
    ) {}

    public function request(Request $request, string $teamId, string $userId): void
    {
        ($this->requestAction)($request, $teamId, $userId);
    }

    public function deliver(string $teamId, string $actorId, string $targetId, string $actorProof, string $targetProof, int $epoch, int $actorRevision, int $targetRevision): void
    {
        try {
            if (! app(TransactionalMail::class)->available()) {
                throw new RuntimeException('Email delivery is temporarily unavailable.');
            }
            DB::transaction(function () use ($teamId, $actorId, $targetId, $actorProof, $targetProof, $epoch, $actorRevision, $targetRevision): void {
                AccessMutationLock::acquire();
                $team = $this->admission->team($teamId, lock: true);
                $actor = User::query()->whereKey($actorId)->lockForUpdate()->first();
                $target = User::query()->whereKey($targetId)->lockForUpdate()->first();
                if ($team === null || $actor === null || $target === null
                    || (int) $actor->access_revision !== $actorRevision || (int) $target->access_revision !== $targetRevision
                    || ! hash_equals($this->portal->credentialFingerprint($actor), $actorProof)
                    || ! hash_equals($this->portal->credentialFingerprint($target), $targetProof)) {
                    return;
                }
                $policy = $this->settings->current(lock: true);
                if (! $policy['forgot_password_enabled'] || ! $policy['reset_email_enabled'] || $policy['recovery_epoch'] !== $epoch) {
                    return;
                }
                try {
                    $this->access->authorize($actor, $target, $team);
                } catch (HttpExceptionInterface) {
                    return;
                }
                $status = Password::broker()->sendResetLink(['email' => $target->email], function (User $user, #[\SensitiveParameter] string $token) use ($target): void {
                    abort_unless($user->is($target), 409);
                    $user->notifyNow(new AssistedResetPassword($token));
                });
                if ($status === Password::RESET_LINK_SENT) {
                    $this->membership->recordChangeLocked($team, $actor, 'member.reset_email_sent', (string) $target->getKey());
                }
            });
        } catch (Throwable) {
            // Preserve ordinary broker throttling and never retain transport exception details.
            throw new RuntimeException('Password reset assistance processing failed.');
        }
    }
}
