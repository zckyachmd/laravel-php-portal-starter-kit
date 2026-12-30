<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\PortalSession;
use App\Auth\PortalUrl;
use App\Models\User;
use App\Services\Settings\ApplicationBranding;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\SupportPhone;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class ApplicationSettingsController
{
    public function __construct(private readonly PortalSession $portal, private readonly ApplicationSettings $settings, private readonly ApplicationBranding $branding) {}

    public function descriptor(): JsonResponse
    {
        // Public allowlist only; not the admin audit or mutation endpoint.
        return response()->json(Arr::only($this->settings->current(), ['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'locale_locked', 'timezone_locked', 'version', 'brand']))->withHeaders([
            'Cache-Control' => 'no-store, private',
            'X-Portal-Url-Prefix' => PortalUrl::header(),
        ]);
    }

    public function brandImage(Request $request, string $kind): Response
    {
        $revision = $request->query('revision');
        abort_unless(is_string($revision), 404);
        $asset = $this->branding->image($kind, $revision);

        return response($asset['bytes'], 200, [
            'Content-Type' => $asset['mime'],
            'Cache-Control' => 'no-store, private',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline',
        ]);
    }

    public function show(Request $request): JsonResponse
    {
        $this->authorize($request, manage: false);

        return response()->json($this->settings->current());
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $this->authorize($request, manage: true);
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100', 'not_regex:/[\x00-\x1F\x7F]/'],
            'tagline' => ['present', 'nullable', 'string', 'max:160', 'not_regex:/[\x00-\x1F\x7F]/'],
            'support_email' => ['present', 'nullable', 'email', 'max:255'],
            'support_phone' => ['bail', 'sometimes', 'nullable', 'string', 'max:40', function (string $attribute, mixed $value, \Closure $fail): void {
                if (is_string($value) && SupportPhone::normalize($value) === null) {
                    $fail('Enter an international phone number starting with + and 7 to 15 digits.');
                }
            }],
            'default_locale' => ['required', Rule::in(['en', 'id'])],
            'default_timezone' => ['required', 'string', 'timezone:all', 'max:64'],
            'default_appearance' => ['required', Rule::in(['system', 'light', 'dark'])],
            'locale_locked' => ['required', 'boolean:strict'],
            'timezone_locked' => ['required', 'boolean:strict'],
            'branding_upload_enabled' => ['sometimes', 'boolean:strict'],
            'profile_cover_upload_enabled' => ['sometimes', 'boolean:strict'],
            'brand_images' => ['sometimes', 'array:logo,artwork'],
            'brand_images.logo' => ['sometimes', 'nullable', 'string', 'max:'.ApplicationBranding::MAX_BASE64],
            'brand_images.artwork' => ['sometimes', 'nullable', 'string', 'max:'.ApplicationBranding::MAX_BASE64],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ]);
        $current = DB::transaction(function () use ($request, $actor, $validated): array {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->authorize($request, manage: true);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');

            return $this->settings->change($locked, [
                'name' => trim($validated['name']),
                'tagline' => trim($validated['tagline'] ?? ''),
                'support_email' => $validated['support_email'],
                ...(array_key_exists('support_phone', $validated) ? ['support_phone' => $validated['support_phone'] === null ? null : SupportPhone::normalize($validated['support_phone'])] : []),
                'default_locale' => $validated['default_locale'],
                'default_timezone' => $validated['default_timezone'],
                'default_appearance' => $validated['default_appearance'],
                'locale_locked' => $validated['locale_locked'],
                'timezone_locked' => $validated['timezone_locked'],
            ], $validated['version'], $validated['brand_images'] ?? [], $validated['branding_upload_enabled'] ?? null, $validated['profile_cover_upload_enabled'] ?? null);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return response()->json($current);
    }

    private function authorize(Request $request, bool $manage): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $user = $this->portal->user();
        abort_unless($user !== null, 401);
        $capabilities = $this->portal->grantedCapabilities($user);
        abort_unless(in_array(ApplicationSettings::VIEW, $capabilities, true)
            && (! $manage || in_array(ApplicationSettings::MANAGE, $capabilities, true)), 403);

        return $user;
    }
}
