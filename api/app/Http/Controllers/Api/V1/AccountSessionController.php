<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\DatabaseSessions;
use App\Auth\PortalSession;
use App\Auth\RecoveryCodeRotation;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class AccountSessionController
{
    public function __construct(private readonly PortalSession $portal, private readonly DatabaseSessions $sessions) {}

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
        $user = $this->user();
        abort_if(hash_equals($this->sessions->opaqueId($user, $request->session()->getId()), $id), 409, 'Use sign out to end the current session.');
        abort_unless(preg_match('/^[a-f0-9]{64}$/D', $id) === 1, 404);

        DB::transaction(function () use ($request, $user, $id): void {
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $user->refresh();
            abort_unless(in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true)
                && $this->portal->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 403);
            foreach ($this->sessions->activeFor($locked)->cursor() as $row) {
                if (hash_equals($this->sessions->opaqueId($locked, $row->id), $id)) {
                    abort_unless($this->sessions->activeFor($locked)->where('id', $row->id)->delete() === 1, 404);
                    app(RecoveryCodeRotation::class)->forgetSession($locked, $row->id);

                    return;
                }
            }
            abort(404);
        });

        return response()->noContent();
    }

    public function revokeOthers(Request $request): Response
    {
        abort_unless($request->all() === [], 422, 'This action does not accept account or device identifiers.');
        $user = $this->user();
        DB::transaction(function () use ($request, $user): void {
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $user->refresh();
            abort_unless(in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true)
                && $this->portal->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
            // Revoke all other owned rows, including expired rows, but never another account.
            $this->sessions->revoke($locked, $request->session()->getId());
            app(RecoveryCodeRotation::class)->forgetUser($locked);
            $locked->forceFill(['remember_token' => Str::random(60)])->save();
            // In-flight sessions cannot restore an older credential proof.
            $locked->increment('auth_security_version');
            DB::table('account_security_event_audit')->insert([
                'id' => (string) Str::uuid7(),
                'actor_user_id' => $locked->getKey(),
                'event' => 'sessions_revoked_others',
                'created_at' => now(),
            ]);
        });
        // Keep the currently proved device authenticated with the new fingerprint.
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user->refresh());
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);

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
