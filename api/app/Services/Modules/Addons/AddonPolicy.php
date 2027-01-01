<?php

namespace App\Services\Modules\Addons;

use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Auth\PortalSession;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/** Single typed policy authority used by both future Modules and Settings entry points. */
final class AddonPolicy
{
    public function __construct(
        private readonly AddonRuntimeRegistry $registry,
        private readonly AddonPermissions $permissions,
        private readonly RuntimeSettings $runtime,
        private readonly AdmissionAccess $admission,
        private readonly PortalSession $portal,
    ) {}

    /** @return array{enabled:bool,policy_version:int,deployment_available:bool} */
    public function current(AddonKey $key, bool $lock = false): array
    {
        $adapter = $this->registry->require($key);
        abort_unless($this->permissions->registered($key), 404);
        $clock = $this->runtime->revision($key->value, $lock);
        $settings = $this->runtime->read($adapter->settingsClass());
        $enabled = $settings->toArray()['enabled'] ?? null;
        abort_unless(is_bool($enabled), 503, 'Add-on policy is unavailable.');
        abort_unless($lock || $clock === $this->runtime->revision($key->value), 409, 'Add-on policy changed. Reload current settings.');

        return ['enabled' => $enabled, 'policy_version' => $clock['version'], 'deployment_available' => $adapter->deploymentAvailable()];
    }

    /**
     * Internal Modules projection for code-registered adapters. Missing permission registration is a
     * truthful unavailable row with no activation or settings authority. The caller authorizes Modules visibility.
     *
     * @return array<string,mixed>|null
     */
    public function descriptor(User $actor, AddonKey $key): ?array
    {
        $adapter = $this->registry->find($key);
        if ($adapter === null) {
            return null;
        }
        $currentActor = User::query()->useWritePdo()->whereKey($actor->getKey())->first();
        abort_unless($currentActor !== null && $currentActor->isActive() && $currentActor->hasVerifiedEmail(), 403);
        $grants = $this->portal->grantedCapabilities($currentActor);
        abort_unless(in_array(PortalSession::ENTRY_PERMISSION, $grants, true), 403);
        if (! $this->permissions->registered($key)) {
            return $this->unavailableDescriptor($key);
        }
        $view = in_array($key->settingsPermission('view'), $grants, true);
        $activate = array_diff($this->activationPermissions($key), $grants) === [];
        $route = $adapter->settingsRouteKey();
        $route = $view && $route === $key->settingsRouteKey() ? $route : null;
        try {
            $policy = $this->current($key);

            $route = $policy['deployment_available'] ? $route : null;

            return [
                'key' => $key->value, 'state' => $policy['enabled'] ? 'enabled' : 'disabled',
                'policy_version' => $policy['policy_version'], 'deployment_available' => $policy['deployment_available'],
                'can_activate' => $activate && ($policy['enabled'] || $policy['deployment_available']),
                'can_view_settings' => $route !== null, 'settings_route_key' => $route,
            ];
        } catch (HttpExceptionInterface $exception) {
            if (! in_array($exception->getStatusCode(), [409, 503], true)) {
                throw $exception;
            }

            return $this->unavailableDescriptor($key);
        }
    }

    /** @return array<string,mixed> */
    private function unavailableDescriptor(AddonKey $key): array
    {
        return [
            'key' => $key->value, 'state' => 'unavailable', 'policy_version' => null,
            'deployment_available' => false, 'can_activate' => false,
            'can_view_settings' => false, 'settings_route_key' => null,
        ];
    }

    public function requireEnabled(AddonKey $key): void
    {
        $current = $this->current($key);
        abort_unless($current['enabled'] && $current['deployment_available'], 404);
    }

    /** @return array{token:string,policy_version:int,enabled:bool} */
    public function review(Request $request, AddonKey $key, bool $enabled, int $expected): array
    {
        $actor = $this->actor($request, $key, lock: false);
        $current = $this->current($key);
        abort_unless($current['policy_version'] === $expected, 409, 'Add-on policy changed. Reload current settings.');
        abort_if($current['enabled'] === $enabled, 409, 'Add-on policy is already in the requested state.');
        abort_if($enabled && ! $current['deployment_available'], 422, 'Add-on is unavailable in this deployment.');
        $token = Str::random(64);
        $request->session()->forget('auth.password_confirmed_at');
        $request->session()->put('portal.addon_activation_review', [
            'token_hash' => hash('sha256', $token), 'actor' => (string) $actor->getKey(),
            'key' => $key->value, 'enabled' => $enabled, 'version' => $expected,
            'reviewed_at' => now()->timestamp,
        ]);

        return ['token' => $token, 'policy_version' => $expected, 'enabled' => $enabled];
    }

    /** @return array{enabled:bool,policy_version:int,deployment_available:bool} */
    public function commit(Request $request, AddonKey $key, bool $enabled, int $expected, string $reviewToken): array
    {
        abort_unless(strlen($reviewToken) === 64, 422, 'Review the current change again.');
        $result = DB::transaction(function () use ($request, $key, $enabled, $expected, $reviewToken): array {
            AccessMutationLock::acquire();
            $actor = $this->actor($request, $key, lock: true);
            $review = $request->session()->get('portal.addon_activation_review');
            $time = now()->timestamp;
            abort_unless(is_array($review) && is_string($review['token_hash'] ?? null)
                && hash_equals($review['token_hash'], hash('sha256', $reviewToken))
                && ($review['actor'] ?? null) === (string) $actor->getKey()
                && ($review['key'] ?? null) === $key->value
                && ($review['enabled'] ?? null) === $enabled && ($review['version'] ?? null) === $expected
                && is_int($review['reviewed_at'] ?? null) && $review['reviewed_at'] <= $time
                && $time - $review['reviewed_at'] < 300, 409, 'Review the current change again.');
            $this->admission->freshProof($request);
            abort_unless((int) $request->session()->get('auth.password_confirmed_at') >= $review['reviewed_at'], 423, 'Fresh identity verification is required.');

            return $this->change($actor, $key, $enabled, $expected);
        });
        $request->session()->forget(['portal.addon_activation_review', 'auth.password_confirmed_at']);

        return $result;
    }

    private function actor(Request $request, AddonKey $key, bool $lock): User
    {
        abort_if(TeamWorkspaceAccess::scopedRequest($request), 403);
        abort_unless($this->permissions->registered($key), 404);
        $actor = $this->admission->actor($request, manager: true, lock: $lock);
        $actor->unsetRelations();
        abort_unless(array_diff([PortalSession::ENTRY_PERMISSION, ...$this->activationPermissions($key)], $this->portal->grantedCapabilities($actor)) === [], 403);

        return $actor;
    }

    /** @return list<string> */
    private function activationPermissions(AddonKey $key): array
    {
        $adapter = $this->registry->require($key);
        $additional = $adapter instanceof AddonActivationRequirements ? $adapter->additionalActivationPermissions() : [];
        throw_unless(array_diff($additional, $this->permissions->application($key)) === [], LogicException::class, 'Invalid add-on activation permission definition.');

        return array_values(array_unique([$key->settingsPermission('view'), $key->settingsPermission('activate'), ...$additional]));
    }

    /** @return array{enabled:bool,policy_version:int,deployment_available:bool} */
    private function change(User $actor, AddonKey $key, bool $enabled, int $expected): array
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $adapter = $this->registry->require($key);
        $current = $this->current($key, lock: true);
        abort_unless($current['policy_version'] === $expected, 409, 'Add-on policy changed. Reload current settings.');
        abort_if($current['enabled'] === $enabled, 409, 'Add-on policy is already in the requested state.');
        abort_if($enabled && ! $current['deployment_available'], 422, 'Add-on is unavailable in this deployment.');
        $version = $this->runtime->advance($key->value, $expected);
        $this->runtime->save($this->runtime->read($adapter->settingsClass()), ['enabled' => $enabled]);
        $this->runtime->audit($actor, $key->value, $version, ['enabled' => $current['enabled']], ['enabled' => $enabled]);
        $adapter->policyChanged($actor, $enabled, $version);

        return $this->current($key, lock: true);
    }
}
