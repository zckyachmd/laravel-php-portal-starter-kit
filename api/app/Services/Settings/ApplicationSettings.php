<?php

namespace App\Services\Settings;

use App\Enums\Realtime\InvalidationTopic;
use App\Models\User;
use App\Services\Account\ProfileCover;
use App\Services\Audit\SettingsActivity;
use App\Services\Realtime\Invalidation;
use App\Settings\ApplicationAppearanceSettings;
use App\Settings\ApplicationSettings as ApplicationPolicy;
use App\Settings\BrandingSettings;
use App\Settings\ProfileSettings;
use Illuminate\Support\Facades\DB;

/**
 * @phpstan-import-type Palette from AppearancePalette
 *
 * @phpstan-type SettingValues array{name:string,tagline:string,support_email:?string,support_phone?:?string,default_locale:string,default_timezone:string,default_appearance:string,locale_locked:bool,timezone_locked:bool}
 * @phpstan-type SettingSnapshot array{name:string,tagline:string,support_email:?string,support_phone:?string,default_locale:string,default_timezone:string,default_appearance:string,locale_locked:bool,timezone_locked:bool,palette:Palette,version:int,brand:array{logo:?string,artwork:?string,upload_available:bool},branding_upload_enabled:bool,branding_upload_capable:bool,profile_cover_upload_enabled:bool,profile_cover_upload_capable:bool,profile_cover_upload_available:bool}
 */
final class ApplicationSettings
{
    public const VIEW = 'settings.application.view';

    public const MANAGE = 'settings.application.manage';

    public function __construct(private readonly ApplicationBranding $branding, private readonly RuntimeSettings $runtime, private readonly ProfileCover $cover) {}

    /** @return array{default_locale:string,default_timezone:string,default_appearance:string,locale_locked:bool,timezone_locked:bool} */
    public function preferencePolicy(bool $lock = false): array
    {
        // Preference writes must exclude policy changes, but can run for different accounts concurrently.
        $clock = $lock ? $this->runtime->sharedRevision('application') : $this->runtime->revision('application');
        $application = $this->runtime->read(ApplicationPolicy::class);
        abort_unless($lock || $clock === $this->runtime->revision('application'), 409, 'Application settings changed. Reload current settings.');

        return [
            'default_locale' => $application->default_locale, 'default_timezone' => $application->default_timezone,
            'default_appearance' => $application->default_appearance, 'locale_locked' => $application->locale_locked,
            'timezone_locked' => $application->timezone_locked,
        ];
    }

    /** @return SettingSnapshot */
    public function current(bool $lock = false): array
    {
        $clock = $this->runtime->revision('application', $lock);
        $application = $this->runtime->read(ApplicationPolicy::class);
        $branding = $this->runtime->read(BrandingSettings::class);
        $appearance = $this->runtime->read(ApplicationAppearanceSettings::class);
        $profile = $this->runtime->read(ProfileSettings::class);
        abort_unless($lock || $clock === $this->runtime->revision('application'), 409, 'Application settings changed. Reload current settings.');
        $brandCapable = $this->branding->capable();
        $coverCapable = $this->cover->capable();

        return [
            'name' => $application->name, 'tagline' => $application->tagline, 'support_email' => $application->support_email, 'support_phone' => $application->support_phone,
            'default_locale' => $application->default_locale, 'default_timezone' => $application->default_timezone, 'default_appearance' => $application->default_appearance,
            'locale_locked' => $application->locale_locked, 'timezone_locked' => $application->timezone_locked,
            'version' => $clock['version'],
            'palette' => AppearancePalette::fromSettings($appearance),
            'brand' => ['logo' => $branding->logo_revision, 'artwork' => $branding->artwork_revision, 'upload_available' => $branding->upload_enabled && $brandCapable],
            'branding_upload_enabled' => $branding->upload_enabled, 'branding_upload_capable' => $brandCapable,
            'profile_cover_upload_enabled' => $profile->cover_upload_enabled, 'profile_cover_upload_capable' => $coverCapable, 'profile_cover_upload_available' => $profile->cover_upload_enabled && $coverCapable,
        ];
    }

    /** @param SettingValues $values @param array<string, string|null> $images @param Palette|null $palette @return SettingSnapshot */
    public function change(User $actor, array $values, int $expectedVersion, array $images = [], ?bool $brandingEnabled = null, ?bool $coverEnabled = null, ?array $palette = null): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Application setting update requires a transaction.');
        $current = $this->current(lock: true);
        abort_unless($current['version'] === $expectedVersion, 409, 'Application settings changed. Reload the current settings.');
        $brandingEnabled ??= $current['branding_upload_enabled'];
        $coverEnabled ??= $current['profile_cover_upload_enabled'];
        $palette ??= $current['palette'];
        abort_if($brandingEnabled && ! $current['branding_upload_enabled'] && ! $current['branding_upload_capable'], 422, 'Brand image upload is unavailable.');
        abort_if($coverEnabled && ! $current['profile_cover_upload_enabled'] && ! $current['profile_cover_upload_capable'], 422, 'Profile cover upload is unavailable.');
        abort_if(! $brandingEnabled && count(array_filter($images, fn ($value) => $value !== null)) > 0, 403, 'Brand image upload is disabled.');
        $profile = $this->runtime->read(ProfileSettings::class);
        $images = $this->branding->prepare($images, $brandingEnabled);
        $media = $this->branding->updates($images, ['logo' => $current['brand']['logo'], 'artwork' => $current['brand']['artwork']]);
        if ($values === array_intersect_key($current, $values) && $media === [] && $brandingEnabled === $current['branding_upload_enabled'] && $coverEnabled === $current['profile_cover_upload_enabled'] && $palette === $current['palette']) {
            return $current;
        }
        $version = $this->runtime->advance('application', $expectedVersion);
        $this->runtime->save($this->runtime->read(ApplicationPolicy::class), $values);
        $this->runtime->save($this->runtime->read(ApplicationAppearanceSettings::class), AppearancePalette::properties($palette));
        $brand = $this->runtime->read(BrandingSettings::class);
        $brandValues = ['upload_enabled' => $brandingEnabled];
        foreach (['logo', 'favicon', 'artwork'] as $kind) {
            if (! array_key_exists($kind.'_revision', $media)) {
                continue;
            }
            $revision = $media[$kind.'_revision'];
            if ($kind !== 'favicon') {
                $brandValues[$kind.'_revision'] = $revision;
            }
            if ($revision === null) {
                DB::table('branding_media')->where('kind', $kind)->delete();
            } else {
                DB::table('branding_media')->updateOrInsert(['kind' => $kind], ['revision' => $revision, 'image' => $media[$kind.'_image']]);
            }
        }
        $this->runtime->save($brand, $brandValues);
        $this->runtime->save($profile, ['cover_upload_enabled' => $coverEnabled]);
        $saved = $this->current();
        $audit = $saved;
        $previous = $current;
        unset($audit['version'], $previous['version']);
        app(SettingsActivity::class)->changed($actor, 'settings_app', $version, $previous, $audit);

        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::ApplicationPolicy, $version);

        return $saved;
    }
}
