<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Chat\DirectTypingCache;
use App\Services\Realtime\RealtimeSession;
use App\Support\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use stdClass;
use Throwable;

final class SpaceTypingService
{
    public function __construct(private readonly ChatSpaceMessageAccess $access, private readonly ChatSpaceDeliveryAuthority $authority, private readonly SpaceTypingCache $cache, private readonly PortalSession $portal) {}

    private function context(ChatScope $scope, ChatSpaceKind $kind, stdClass $space): string
    {
        return $this->cache->digest(json_encode([$scope->mode->value, $scope->teamId, $kind->value, $space->id, $space->roster_version], JSON_THROW_ON_ERROR));
    }

    private function participant(string $id, int $epoch): string
    {
        return $this->cache->digest('participant:'.$id.':'.$epoch);
    }

    /** @return list<string> */
    private function sessions(User $user): array
    {
        $rows = DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()->where('user_id', $user->getKey())
            ->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)->orderByDesc('last_activity')->orderBy('id')->limit(32)->get(['id']);
        $sessions = [];
        foreach ($rows as $row) {
            if (is_string($row->id) && RealtimeSession::admittedState($user, $row->id, $this->portal) !== null) {
                $sessions[] = $row->id;
            }
        }

        return $sessions;
    }

    public function write(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $epoch, string $clientId, bool $active): void
    {
        DB::transaction(function () use ($request, $scope, $kind, $spaceId, $epoch, $clientId, $active): void {
            AccessMutationLock::acquire();
            [, $space, $participant] = $this->access->locked($request, $scope, $kind, $spaceId, $epoch, ChatSpaceCapability::Send);
            $user = $this->portal->user();
            if (! $this->cache->enabled() || $user === null || ! in_array($request->session()->getId(), $this->sessions($user), true)) {
                return;
            }
            $this->cache->change($this->context($scope, $kind, $space), $this->participant($participant->participantId, $epoch), $request->session()->getId(), $clientId, $active);
        });
    }

    /** @return array{typing_count:int,names:list<string>,expires_in_ms:int} */
    public function read(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $epoch): array
    {
        return DB::transaction(function () use ($request, $scope, $kind, $spaceId, $epoch): array {
            AccessMutationLock::acquire();
            [$actor, $space] = $this->access->locked($request, $scope, $kind, $spaceId, $epoch, ChatSpaceCapability::View);
            $candidates = $this->cache->candidates($this->context($scope, $kind, $space));
            if ($candidates === []) {
                return ['typing_count' => 0, 'names' => [], 'expires_in_ms' => 0];
            }
            // One bounded roster query; only the at-most-12 live candidate hashes require current authority/session checks.
            $rows = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $spaceId)->where('team_id', $scope->teamId)
                ->where('membership_id', '<>', $actor->id)->whereNull('left_at')->orderBy('id')->limit(200)->get();
            $count = 0;
            $names = [];
            $expires = 0;
            foreach ($rows as $row) {
                $signals = $candidates[$this->participant((string) $row->id, (int) $row->epoch)] ?? [];
                if ($signals === []) {
                    continue;
                }
                try {
                    [$peer] = $this->authority->currentLocked($scope, $kind, $space, $row, (int) $row->epoch, ChatSpaceCapability::Send);
                    $expiry = 0;
                    foreach ($this->sessions($peer) as $session) {
                        $expiry = max($expiry, $signals[$this->cache->digest('session:'.$session)] ?? 0);
                    }
                    if ($expiry <= now()->timestamp) {
                        continue;
                    }
                    $count++;
                    $expires = max($expires, $expiry);
                    if (count($names) < 3) {
                        $names[] = mb_substr(trim(preg_replace('/[\p{Cc}]/u', '', (string) $peer->name) ?? ''), 0, 80);
                    }
                } catch (ChatAdmissionDenied) {
                    continue;
                } catch (Throwable) {
                    // No unverifiable sender indicator.
                    continue;
                }
            }
            $remaining = max(0, min(DirectTypingCache::TTL_SECONDS, $expires - now()->timestamp)) * 1000;

            return $remaining === 0 ? ['typing_count' => 0, 'names' => [], 'expires_in_ms' => 0] : ['typing_count' => $count, 'names' => $names, 'expires_in_ms' => $remaining];
        });
    }
}
