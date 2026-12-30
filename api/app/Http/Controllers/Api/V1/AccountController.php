<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PortalSession;
use App\Models\User;
use App\Services\Account\PendingEmailChange;
use App\Services\Account\ProfileAvatar;
use App\Services\Account\ProfileCover;
use App\Services\Settings\UsernamePolicy;
use Illuminate\Auth\Middleware\RequirePassword;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class AccountController
{
    public function __construct(private readonly PortalSession $portal, private readonly PendingEmailChange $pending, private readonly ProfileCover $covers, private readonly ProfileAvatar $avatars) {}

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
            'cover' => ['sometimes', 'array:template,image,expected_revision', 'required_array_keys:template,image,expected_revision'],
            'cover.template' => ['required_with:cover', Rule::in(ProfileCover::TEMPLATES)],
            'cover.image' => ['nullable', 'string', 'max:'.ProfileCover::MAX_BASE64],
            'cover.expected_revision' => ['nullable', 'uuid'],
            'avatar' => ['sometimes', 'array:image,expected_revision', 'required_array_keys:image,expected_revision'],
            'avatar.image' => ['nullable', 'string', 'max:'.ProfileAvatar::MAX_BASE64],
            'avatar.expected_revision' => ['nullable', 'uuid'],
        ]);

        $update = function () use ($request, $user, $validated): JsonResponse {
            /** @var array{template:string,image:?string,expected_revision:?string}|null $cover */
            $cover = $validated['cover'] ?? null;
            $prepared = $cover === null ? null : $this->covers->prepare($cover['template'], $cover['image'], $cover['expected_revision']);
            /** @var array{image:?string,expected_revision:?string}|null $avatar */
            $avatar = $validated['avatar'] ?? null;
            $preparedAvatar = $avatar === null ? null : $this->avatars->prepare($avatar['image'], $avatar['expected_revision']);
            $this->pending->update($request, $user, $validated['name'], $validated['username'], $validated['email'], $prepared, $preparedAvatar);

            return response()->json($this->identity($user));
        };

        return $validated['email'] === $user->email ? $update() : $proof->handle($request, $update);
    }

    public function coverImage(Request $request): Response
    {
        $revision = $request->query('revision');
        abort_unless(is_string($revision) && Str::isUuid($revision), 404);

        return response($this->covers->currentImage($this->user(), $revision), 200, [
            'Content-Type' => 'image/jpeg',
            'Content-Disposition' => 'inline; filename="profile-cover.jpg"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function avatarImage(Request $request): Response
    {
        $revision = $request->query('revision');
        abort_unless(is_string($revision) && Str::isUuid($revision), 404);

        return response($this->avatars->currentImage($this->user(), $revision), 200, [
            'Content-Type' => 'image/jpeg',
            'Content-Disposition' => 'inline; filename="profile-avatar.jpg"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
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
            'passkey_factor_required' => $user->passkey_factor_required === true,
            'can_convert_passkey_purpose' => $this->portal->canConvertPasskeyPurpose($user),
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

    /** @return array{id:string,name:string,username:string,email:string,email_verified:bool,pending_email:?string,pending_email_expires_at:?string,profile_updated_at:?string,cover:array{template:string,custom:bool,revision:?string,upload_available:bool},avatar:array{custom:bool,revision:?string,upload_available:bool},username_policy:array{allow_username_edit:bool,username_pattern:string,username_min_length:int,username_max_length:int,username_allowed_separators:list<string>}} */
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
            'cover' => $this->covers->metadata($user),
            'avatar' => $this->avatars->metadata($user),
            'username_policy' => app(UsernamePolicy::class)->presentation(),
        ];
    }
}
