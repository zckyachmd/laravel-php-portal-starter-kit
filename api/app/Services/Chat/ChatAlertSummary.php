<?php

namespace App\Services\Chat;

use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Admission\ChatSessionAccess;
use App\Services\Chat\Direct\ChatDirectDirectory;
use App\Services\Chat\Spaces\ChatSpaceDirectory;
use App\Services\Installation\InstallationProfile;
use App\Support\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ChatAlertSummary
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly ChatSessionAccess $access,
        private readonly InstallationProfile $installation,
        private readonly ChatDirectDirectory $direct,
        private readonly ChatSpaceDirectory $spaces,
    ) {}

    public function current(Request $request, ?string $team): array
    {
        return DB::transaction(function () use ($request, $team): array {
            AccessMutationLock::acquire();
            $state = $this->portal->state($request);
            $user = $this->portal->user();
            abort_unless($user !== null && in_array($state, ['authenticated', 'team_workspace'], true), 403);
            $access = $this->access->forUser($user, $state);
            $mode = $this->installation->verifyMarker();
            $scopes = $mode === TeamsMode::SingleWorkspace
                ? (($access['application'] ?? false) ? [null] : [])
                : ($access['teams'] ?? []);
            if ($team !== null) {
                abort_unless(in_array($team, $scopes, true), 404);
                $scopes = [$team];
            }
            $authorities = [];
            $rooms = [];
            foreach ($scopes as $id) {
                $scope = ChatScope::forMode($mode, $id);
                $kinds = $id === null ? ['direct'] : ['direct', 'channel', 'private_group'];
                foreach ($kinds as $kind) {
                    try {
                        // Navigation eligibility is only a hint. Recheck each exact kind and
                        // participant snapshot using the same authority as its directory.
                        $result = $kind === 'direct'
                            ? $this->direct->alertsLocked($request, $scope)
                            : $this->spaces->alertsLocked($request, $scope, ChatSpaceKind::from($kind));
                        $authorities[] = ['scope' => $id ?? 'app', 'kind' => $kind, 'authority' => $result['authority']];
                        $rooms = self::newest([...$rooms, ...$result['rooms']]);
                    } catch (ChatAdmissionDenied) {
                        // Disabled kinds, revoked grants and unavailable admission expose no metadata.
                    }
                }
            }

            return ['authorities' => $authorities, 'rooms' => $rooms, 'unread_count' => min(ChatRecentState::UNREAD_CAP, array_sum(array_column($rooms, 'unread')))];
        });
    }

    /** A duplicate projection cannot inflate an aggregate. Keep memory bounded across teams. */
    private static function newest(array $rooms): array
    {
        $unique = [];
        foreach ($rooms as $room) {
            $key = $room['scope'].':'.$room['kind'].':'.$room['id'];
            $unique[$key] = $room;
        }
        $rooms = array_values($unique);
        usort($rooms, static fn (array $a, array $b): int => strcmp($b['incoming_at'], $a['incoming_at']) ?: strcmp($a['id'], $b['id']));

        return array_slice($rooms, 0, ChatRecentState::UNREAD_CAP);
    }
}
