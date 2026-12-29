<?php

namespace App\Access;

use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Jobs\SendTeamPasswordResetAssistance;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Notifications\AssistedResetPassword;
use App\Teams\TeamAccess;
use App\Teams\TeamMembershipService;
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
        private readonly TeamAccess $teams,
        private readonly TeamMembershipService $membership,
        private readonly PortalSession $portal,
        private readonly AccessSettings $settings,
    ) {}

    public function request(Request $request, string $teamId, string $userId): void
    {
        abort_if(app()->environment('production') && config('queue.default') === 'sync', 503, 'Password recovery is temporarily unavailable.');
        DB::transaction(function () use ($request, $teamId, $userId): void {
            AccessMutationLock::acquire();
            $actor = $this->admission->actor($request, manager: true, lock: true);
            $this->admission->freshProof($request);
            $team = $this->admission->team($teamId, lock: true);
            abort_unless($team !== null, 404);
            $target = User::query()->whereKey($userId)->lockForUpdate()->firstOrFail();
            $this->authorize($actor, $target, $team);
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

    public function deliver(string $teamId, string $actorId, string $targetId, string $actorProof, string $targetProof, int $epoch, int $actorRevision, int $targetRevision): void
    {
        try {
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
                    $this->authorize($actor, $target, $team);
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

    private function authorize(User $actor, User $target, Team $team): void
    {
        $scope = $this->teams->scoped($actor, $team);
        abort_unless($actor->isActive() && $actor->hasVerifiedEmail() && $this->admission->hasEntry($actor)
            && $scope['admin'] && in_array('team.members.reset_email', $scope['permissions'], true)
            && $team->active, 403);
        abort_if($actor->is($target), 403);
        abort_unless(TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $target->getKey())->where('active', true)->exists(), 404);
        abort_unless($target->isActive() && $target->hasVerifiedEmail() && filled($target->getAuthPassword()), 409, 'The account is not eligible.');
    }
}
