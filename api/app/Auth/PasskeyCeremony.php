<?php

namespace App\Auth;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;
use Laravel\Passkeys\Passkeys;
use LogicException;

final class PasskeyCeremony
{
    public function __construct(private readonly PortalSession $portal, private readonly VerificationLink $origin) {}

    public function configure(): void
    {
        abort_unless(config('portal.passkeys_enabled') === true, 403, 'Passkeys are disabled.');
        $origin = $this->origin->publicOrigin();
        $host = parse_url($origin, PHP_URL_HOST);
        if (! is_string($host) || $host !== Passkeys::relyingPartyId()) {
            throw new LogicException('Passkey relying party ID must equal the trusted application host.');
        }

        Passkeys::allowedOriginsUsing(fn (): array => [$origin]);
    }

    public function authorize(Request $request, string $purpose): ?User
    {
        $this->configure();
        $state = $this->portal->state($request);
        $user = $this->portal->user();
        if ($purpose === 'login') {
            abort_unless($state === 'guest', 409, 'Finish or cancel the current sign-in first.');

            return null;
        }
        abort_unless($user !== null, 401);
        abort_unless($user->hasVerifiedEmail(), 403);
        if ($purpose === 'confirm') {
            abort_unless(in_array($state, ['authenticated', 'team_workspace', 'passkey_challenge_required'], true)
                && $user->hasPasskeysEnabled(), 403);
        } elseif ($purpose === 'registration') {
            $initial = ! $user->hasPasskeysEnabled() && ! $this->portal->hasConfirmedFactor($user)
                && in_array($state, ['mfa_enrollment_required', 'access_required'], true);
            abort_unless($initial || in_array($state, ['authenticated', 'team_workspace'], true), 403);
        } else {
            abort(403);
        }

        return $user;
    }

    public function start(Request $request, string $purpose, ?User $user): void
    {
        $request->session()->forget(['passkey.verification_options', 'passkey.registration_options']);
        $request->session()->put('portal.passkey_ceremony', [
            'nonce' => bin2hex(random_bytes(32)),
            'purpose' => $purpose,
            'started_at' => now()->timestamp,
            'user' => $user?->getKey(),
            'credential' => $user ? $this->portal->credentialFingerprint($user) : null,
        ]);
    }

    public function consume(Request $request, string $purpose, ?User $user): void
    {
        $ceremony = $request->session()->pull('portal.passkey_ceremony');
        // The atomic marker also prevents replay if a concurrent session read
        // rewrites stale options after this request. Use a shared lock-capable cache.
        $nonce = is_array($ceremony) ? ($ceremony['nonce'] ?? null) : null;
        $consumed = is_string($nonce) && preg_match('/^[a-f0-9]{64}$/D', $nonce)
            && Cache::add('portal:passkey-used:'.$nonce, true, (int) ceil(Passkeys::timeout() / 1000) + 10);
        if (! $consumed || ($ceremony['purpose'] ?? null) !== $purpose
            || ! is_int($ceremony['started_at'] ?? null)
            || now()->timestamp - $ceremony['started_at'] >= (int) ceil(Passkeys::timeout() / 1000)
            || ($ceremony['user'] ?? null) !== $user?->getKey()
            || ($ceremony['credential'] ?? null) !== ($user ? $this->portal->credentialFingerprint($user) : null)) {
            $request->session()->forget(['passkey.verification_options', 'passkey.registration_options']);
            throw ValidationException::withMessages(['credential' => 'Passkey session expired. Please try again.']);
        }
    }
}
