<?php

namespace App\Services\Settings;

use App\Enums\Settings\SettingsArea;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

final class SettingsMutation
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly ApplicationSettings $application,
        private readonly AccessSettings $access,
        private readonly AuthenticationSettings $authentication,
        private readonly OperationsPolicy $operations,
    ) {}

    public function authorize(Request $request, SettingsArea $area, bool $manage): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $user = $this->portal->user();
        abort_unless($user !== null, 401);
        $capabilities = $this->portal->grantedCapabilities($user);
        [$view, $write] = $area->permissions();
        abort_unless(in_array($view, $capabilities, true) && (! $manage || in_array($write, $capabilities, true)), 403);

        return $user;
    }

    public function commit(Request $request, User $actor, SettingsArea $area, array $validated): array
    {
        $current = DB::transaction(function () use ($request, $actor, $area, $validated): array {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->authorize($request, $area, manage: true);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');

            return match ($area) {
                SettingsArea::Application => $this->application->change($locked, [
                    'name' => trim($validated['name']),
                    'tagline' => trim($validated['tagline'] ?? ''),
                    'support_email' => $validated['support_email'],
                    ...(array_key_exists('support_phone', $validated) ? ['support_phone' => $validated['support_phone'] === null ? null : SupportPhone::normalize($validated['support_phone'])] : []),
                    'default_locale' => $validated['default_locale'],
                    'default_timezone' => $validated['default_timezone'],
                    'default_appearance' => $validated['default_appearance'],
                    'locale_locked' => $validated['locale_locked'],
                    'timezone_locked' => $validated['timezone_locked'],
                ], $validated['version'], $validated['brand_images'] ?? [], $validated['branding_upload_enabled'] ?? null, $validated['profile_cover_upload_enabled'] ?? null, isset($validated['palette']) ? AppearancePalette::normalize($validated['palette']) : null),
                SettingsArea::Access => $this->access->change($locked, $validated['registration_enabled'], $validated['forgot_password_enabled'], $validated['reset_email_enabled'], $validated['version'], $validated['invitation_enabled'] ?? null),
                SettingsArea::Authentication => $this->authentication->change($locked, $validated['force_mfa'], (int) $validated['version'], $validated['rules'] ?? null, Arr::only($validated, ['password_expiry_days', 'passkeys_enabled', 'allow_username_sign_in', 'allow_username_edit', 'username_pattern', 'username_min_length', 'username_max_length', 'username_allowed_separators', 'password_min_length', 'password_require_uppercase', 'password_require_lowercase', 'password_require_digit', 'password_require_symbol'])),
                SettingsArea::Operations => $this->operations->change($locked, $validated['version'], Arr::except($validated, ['version'])),
            };
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $current;
    }
}
