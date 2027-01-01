<?php

namespace App\Services\Announcements;

use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Auth\PortalSession;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Notifications\Push\PushConfiguration;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Settings\AnnouncementSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class AnnouncementSettingsPolicy
{
    public function __construct(
        private readonly RuntimeSettings $runtime,
        private readonly AddonPolicy $activation,
        private readonly AddonPermissions $permissions,
        private readonly AdmissionAccess $admission,
        private readonly PortalSession $portal,
    ) {}

    /** @return array<string,mixed> */
    public function current(Request $request): array
    {
        $actor = $this->actor($request, manage: false);
        $policy = $this->activation->current(AddonKey::News);
        $settings = $this->runtime->read(AnnouncementSettings::class);
        abort_unless($this->runtime->revision(AnnouncementSettings::group())['version'] === $policy['policy_version'], 409);
        $grants = $this->portal->grantedCapabilities($actor);

        return [...$settings->toArray(), 'version' => $policy['policy_version'], 'deployment_available' => $policy['deployment_available'],
            'capabilities' => ['canView' => true, 'canManage' => in_array('settings.announcements.manage', $grants, true), 'canActivate' => in_array('settings.announcements.activate', $grants, true)],
            'delivery' => ['push' => app(PushConfiguration::class)->credentials() !== null ? 'available' : 'unavailable', 'email' => app(AnnouncementEmailCapability::class)->configured() ? 'available' : 'unavailable']];
    }

    /** @return array{token:string,version:int,default_expiry_days:int,archive_retention_days:int,push_enabled:bool,email_enabled:bool} */
    public function review(Request $request, int $version, int $expiry, int $retention, ?bool $push = null, ?bool $email = null): array
    {
        $actor = $this->actor($request, manage: true);
        $policy = $this->activation->current(AddonKey::News);
        abort_unless($policy['enabled'] && $policy['deployment_available'], 409, 'Enable Announcements before changing policy.');
        abort_unless($policy['policy_version'] === $version, 409);
        $this->validate($expiry, $retention);
        $settings = $this->runtime->read(AnnouncementSettings::class);
        $push ??= $settings->push_enabled;
        $email ??= $settings->email_enabled;
        abort_if($push && ! $settings->push_enabled && app(PushConfiguration::class)->credentials() === null, 422, 'Browser delivery is unavailable.');
        abort_if($email && ! $settings->email_enabled && ! app(AnnouncementEmailCapability::class)->configured(), 422, 'Announcement email is unavailable.');
        abort_if($settings->default_expiry_days === $expiry && $settings->archive_retention_days === $retention && $settings->push_enabled === $push && $settings->email_enabled === $email, 409, 'No policy changes.');
        $token = Str::random(64);
        $request->session()->forget('auth.password_confirmed_at');
        $request->session()->put('portal.news_settings_review', [
            'hash' => hash('sha256', $token), 'actor' => (string) $actor->getKey(), 'version' => $version,
            'expiry' => $expiry, 'retention' => $retention, 'push' => $push, 'email' => $email, 'at' => now()->timestamp,
        ]);

        return ['token' => $token, 'version' => $version, 'default_expiry_days' => $expiry, 'archive_retention_days' => $retention, 'push_enabled' => $push, 'email_enabled' => $email];
    }

    /** @return array<string,mixed> */
    public function commit(Request $request, int $version, int $expiry, int $retention, string $token, ?bool $push = null, ?bool $email = null): array
    {
        $this->validate($expiry, $retention);
        DB::transaction(function () use ($request, $version, $expiry, $retention, $token, $push, $email): void {
            AccessMutationLock::acquire();
            $actor = $this->actor($request, manage: true, lock: true);
            $review = $request->session()->get('portal.news_settings_review');
            $now = now()->timestamp;
            abort_unless(is_array($review) && is_string($review['hash'] ?? null) && hash_equals($review['hash'], hash('sha256', $token))
                && ($review['actor'] ?? null) === (string) $actor->getKey() && ($review['version'] ?? null) === $version
                && ($review['expiry'] ?? null) === $expiry && ($review['retention'] ?? null) === $retention
                && is_bool($review['push'] ?? null) && ($push === null || $review['push'] === $push)
                && is_bool($review['email'] ?? null) && ($email === null || $review['email'] === $email)
                && is_int($review['at'] ?? null) && $review['at'] <= $now && $now - $review['at'] < 300, 409, 'Review the settings again.');
            $this->admission->freshProof($request);
            abort_unless((int) $request->session()->get('auth.password_confirmed_at') >= $review['at'], 423);
            $policy = $this->activation->current(AddonKey::News, lock: true);
            abort_unless($policy['enabled'] && $policy['deployment_available'] && $policy['policy_version'] === $version, 409);
            $settings = $this->runtime->read(AnnouncementSettings::class);
            $push ??= $review['push'];
            $email ??= $review['email'];
            abort_if($email && ! $settings->email_enabled && ! app(AnnouncementEmailCapability::class)->configured(), 422, 'Announcement email is unavailable.');
            abort_if($push && ! $settings->push_enabled && app(PushConfiguration::class)->credentials() === null, 422, 'Browser delivery is unavailable.');
            $before = ['default_expiry_days' => $settings->default_expiry_days, 'archive_retention_days' => $settings->archive_retention_days, 'push_enabled' => $settings->push_enabled, 'email_enabled' => $settings->email_enabled];
            $after = ['default_expiry_days' => $expiry, 'archive_retention_days' => $retention, 'push_enabled' => $push, 'email_enabled' => $email];
            abort_if($before === $after, 409);
            $next = $this->runtime->advance(AnnouncementSettings::group(), $version);
            $this->runtime->save($settings, $after);
            $this->runtime->audit($actor, AnnouncementSettings::group(), $next, $before, $after);
            app(AnnouncementLifecycleIntegration::class)->activationChanged($actor, true, $next);
        });
        $request->session()->forget(['portal.news_settings_review', 'auth.password_confirmed_at']);

        return $this->current($request);
    }

    private function validate(int $expiry, int $retention): void
    {
        abort_unless($expiry >= 1 && $expiry <= 365 && $retention >= 30 && $retention <= 365, 422, 'Invalid Announcement policy.');
    }

    private function actor(Request $request, bool $manage, bool $lock = false): User
    {
        abort_if(TeamWorkspaceAccess::scopedRequest($request), 403);
        abort_unless($this->permissions->registered(AddonKey::News), 404);
        $actor = $this->admission->actor($request, manager: true, lock: $lock);
        $actor->unsetRelations();
        $required = [PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', ...($manage ? ['settings.announcements.manage'] : [])];
        abort_unless(array_diff($required, $this->portal->grantedCapabilities($actor)) === [], 403);

        return $actor;
    }
}
