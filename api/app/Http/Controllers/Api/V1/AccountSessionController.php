<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Account\RevokeAccountSession;
use App\Actions\Account\RevokeOtherAccountSessions;
use App\Models\User;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PortalSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;

final class AccountSessionController
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly DatabaseSessions $sessions,
        private readonly RevokeAccountSession $revokeSession,
        private readonly RevokeOtherAccountSessions $revokeOtherSessions,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $this->user();
        $current = $request->session()->getId();
        $rows = $this->sessions->activeFor($user)->orderByDesc('last_activity')->get(['id', 'ip_address', 'user_agent', 'last_activity']);

        return response()->json(['sessions' => $rows->map(fn ($row) => [
            'id' => $this->sessions->opaqueId($user, $row->id),
            'current' => $row->id === $current,
            'device' => $this->deviceLabel($row->user_agent),
            'ip_address' => is_string($row->ip_address) && filter_var($row->ip_address, FILTER_VALIDATE_IP) ? $row->ip_address : null,
            'last_active_at' => Carbon::createFromTimestampUTC((int) $row->last_activity)->toIso8601String(),
        ])->values()]);
    }

    public function destroy(Request $request, string $id): Response
    {
        $this->revokeSession->execute($request, $this->user(), $id);

        return response()->noContent();
    }

    public function revokeOthers(Request $request): Response
    {
        abort_unless($request->all() === [], 422, 'This action does not accept account or device identifiers.');
        $user = $this->user();
        $this->revokeOtherSessions->execute($request, $user);

        return response()->noContent();
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }

    private function deviceLabel(?string $agent): string
    {
        $agent ??= '';
        $platform = match (true) {
            str_contains($agent, 'iPhone') => 'iPhone',
            str_contains($agent, 'iPad') => 'iPad',
            str_contains($agent, 'Android') => 'Android',
            str_contains($agent, 'Windows') => 'Windows',
            str_contains($agent, 'Macintosh') => 'Mac',
            str_contains($agent, 'Linux') => 'Linux',
            default => 'unknown device',
        };
        $browser = match (true) {
            str_contains($agent, 'Edg') => 'Edge',
            str_contains($agent, 'Firefox') || str_contains($agent, 'FxiOS') => 'Firefox',
            str_contains($agent, 'Chrome') || str_contains($agent, 'CriOS') => 'Chrome',
            str_contains($agent, 'Safari') => 'Safari',
            default => 'Browser',
        };

        return $browser.' on '.$platform;
    }
}
