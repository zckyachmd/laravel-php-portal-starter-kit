<?php

namespace App\Services\Chat\Admission;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\User;
use App\Services\Installation\InstallationProfile;
use App\Services\Settings\RuntimeSettings;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Support\Facades\DB;
use LogicException;

/** Current generation observation only; not role authorization or admission. */
final class ChatAdmissionSnapshotReader
{
    public function __construct(private readonly InstallationProfile $profile, private readonly RuntimeSettings $settings) {}

    /** Caller holds AccessMutationLock; use primary and lock current account and revision rows. */
    public function currentLocked(ChatParticipantIdentity $identity): ChatAdmissionSnapshot
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat admission requires a transaction.');
        }
        if ($this->profile->verifyMarker() !== $identity->scope->mode) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $userId = $identity->id;
        if ($identity->scope->mode === TeamsMode::TeamWorkspace) {
            $membership = DB::table('team_memberships as membership')->useWritePdo()
                ->join('teams as team', 'team.id', '=', 'membership.team_id')
                ->where('membership.id', $identity->id)->where('membership.team_id', $identity->scope->teamId)
                ->where('membership.active', true)->where('team.active', true)->first(['membership.user_id']);
            if ($membership === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $userId = (string) $membership->user_id;
        }
        $user = User::query()->useWritePdo()->whereKey($userId)->lockForUpdate()->first();
        if ($user === null || ! $user->isActive() || ! $user->hasVerifiedEmail()) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        // Current user revision cannot be taken from a cached identity or a request body.
        return new ChatAdmissionSnapshot(
            ChatAdmissionSnapshot::counter($user->access_revision, false),
            $this->settings->revision('authentication', true)['version'],
            $this->settings->revision('chat', true)['version'],
            ChatAdmissionSnapshot::counter($user->auth_security_version, true),
        );
    }
}
