<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PendingEmailChange;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Auth\Middleware\RequirePassword;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class AccountController
{
    public function __construct(private readonly PortalSession $portal, private readonly PendingEmailChange $pending) {}

    public function profile(): JsonResponse
    {
        return response()->json($this->identity($this->user()));
    }

    public function updateProfile(Request $request, RequirePassword $proof): JsonResponse
    {
        $user = $this->user();
        $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'username' => ['required', 'string', 'max:32'],
        ]);
        $request->merge([
            'email' => Str::lower((string) $request->input('email')),
            'username' => Str::lower((string) $request->input('username')),
        ]);
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'username' => ['required', 'string', 'regex:'.User::USERNAME_PATTERN, Rule::unique('users', 'username')->ignore($user->getKey())],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->getKey())],
        ]);

        $update = function () use ($request, $user, $validated): JsonResponse {
            $this->pending->update($request, $user, $validated['name'], $validated['username'], $validated['email']);

            return response()->json($this->identity($user));
        };

        return $validated['email'] === $user->email ? $update() : $proof->handle($request, $update);
    }

    public function preferences(): JsonResponse
    {
        return response()->json($this->preferenceValues($this->user()));
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $user = $this->user();
        $validated = $request->validate([
            'locale' => ['required', Rule::in(['en', 'id'])],
            'timezone' => ['required', 'string', 'max:64', 'timezone:all'],
            'appearance' => ['required', Rule::in(['system', 'light', 'dark'])],
        ]);
        $user->preferences()->updateOrCreate([], $validated);
        $user->unsetRelation('preferences');

        return response()->json($this->preferenceValues($user));
    }

    public function security(Request $request): JsonResponse
    {
        $user = $this->user()->refresh();

        $canDisableTotp = ! $request->session()->has('portal.recovery_pending') && $this->portal->canDisableTotp($user);
        $enabled = $this->portal->hasConfirmedFactor($user);
        $pending = $this->portal->hasVerifiedTotpEnrollment($request, $user)
            || ($request->session()->get('portal.recovery_pending') === $user->getKey()
                && $request->session()->get('portal.account_enrollment') === $user->getKey());
        $counts = $enabled && ! $pending ? $this->recoveryCodeSummary($user) : null;

        return response()->json([
            'totp_enabled' => $enabled,
            'totp_recovery_pending' => $pending,
            'password_enabled' => filled($user->getAuthPassword()),
            'can_disable_totp' => $canDisableTotp,
            'totp_disable_requires_passkey_confirmation' => $canDisableTotp && $user->hasPasskeysEnabled() && ! $this->portal->validPasskeyProof($request, $user),
            'recovery_codes_remaining' => $counts['remaining'] ?? null,
            'recovery_codes_total' => $counts['total'] ?? null,
        ]);
    }

    /** @return array{remaining: int, total: int|null}|null */
    private function recoveryCodeSummary(User $user): ?array
    {
        if (! filled($user->two_factor_recovery_codes)) {
            return null;
        }

        try {
            $counts = $user->recoveryCodeCounts();
        } catch (DecryptException|\TypeError) {
            return null;
        }

        // A legacy set without a recorded issuance size has a known
        // remaining count, not necessarily a known original total.
        $total = $user->two_factor_recovery_code_total;
        if ($total !== null && ($total < 1 || $counts['remaining'] > $total)) {
            return null;
        }

        return ['remaining' => $counts['remaining'], 'total' => $total];
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }

    /** @return array{id:string,name:string,username:string,email:string,email_verified:bool,pending_email:?string,pending_email_expires_at:?string,profile_updated_at:?string} */
    private function identity(User $user): array
    {
        return [
            'id' => (string) $user->getKey(),
            'name' => $user->name,
            'username' => $user->username,
            'email' => $user->email,
            'email_verified' => $user->hasVerifiedEmail(),
            'pending_email' => $user->pending_email,
            'pending_email_expires_at' => $user->pendingEmailExpiry()?->toISOString(),
            'profile_updated_at' => $user->profileUpdatedAt()?->toISOString(),
        ];
    }

    /** @return array{locale:string,timezone:string,appearance:string} */
    private function preferenceValues(User $user): array
    {
        $preferences = $user->preferences;

        return [
            'locale' => $preferences->locale,
            'timezone' => $preferences->timezone,
            'appearance' => $preferences->appearance,
        ];
    }
}
