<?php

namespace App\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * @phpstan-type SettingValues array{name:string,tagline:string,support_email:?string,default_locale:string,default_timezone:string,default_appearance:string,locale_locked:bool,timezone_locked:bool}
 * @phpstan-type SettingSnapshot array{name:string,tagline:string,support_email:?string,default_locale:string,default_timezone:string,default_appearance:string,locale_locked:bool,timezone_locked:bool,version:int,brand:array{logo:?string,artwork:?string,upload_available:bool}}
 */
final class ApplicationSettings
{
    public const VIEW = 'settings.application.view';

    public const MANAGE = 'settings.application.manage';

    public function __construct(private readonly ApplicationBranding $branding) {}

    /** @return SettingSnapshot */
    public function current(bool $lock = false): array
    {
        $query = DB::table('portal_application_settings')->useWritePdo()->where('id', 1);
        $row = ($lock ? $query->lockForUpdate() : $query)->first([
            'name', 'tagline', 'support_email', 'default_locale', 'default_timezone', 'default_appearance',
            'locale_locked', 'timezone_locked', 'version', 'logo_revision', 'artwork_revision',
        ]);
        abort_unless($row !== null, 503, 'Application settings are unavailable.');
        $version = (int) $row->version;
        abort_unless($version >= 1 && $version <= 9007199254740990, 503);
        abort_unless(is_string($row->name) && filled($row->name) && is_string($row->tagline)
            && ($row->support_email === null || is_string($row->support_email))
            && in_array($row->default_locale, ['en', 'id'], true)
            && is_string($row->default_timezone) && in_array($row->default_timezone, timezone_identifiers_list(\DateTimeZone::ALL), true)
            && in_array($row->default_appearance, ['system', 'light', 'dark'], true), 503);

        return [
            'name' => $row->name,
            'tagline' => $row->tagline,
            'support_email' => $row->support_email,
            'default_locale' => $row->default_locale,
            'default_timezone' => $row->default_timezone,
            'default_appearance' => $row->default_appearance,
            'locale_locked' => $this->boolean($row->locale_locked),
            'timezone_locked' => $this->boolean($row->timezone_locked),
            'version' => $version,
            'brand' => [
                'logo' => $row->logo_revision,
                'artwork' => $row->artwork_revision,
                'upload_available' => $this->branding->canUpload(),
            ],
        ];
    }

    /** @param SettingValues $values @param array<string, string|null> $images @return SettingSnapshot */
    public function change(User $actor, array $values, int $expectedVersion, array $images = []): array
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Application setting update requires a transaction.');
        $current = $this->current(lock: true);
        abort_unless($current['version'] === $expectedVersion, 409, 'Application settings changed. Reload the current settings.');
        $previous = $current;
        unset($previous['version']);
        $ordinary = $previous;
        unset($ordinary['brand']);
        $media = $this->branding->updates($images, ['logo' => $current['brand']['logo'], 'artwork' => $current['brand']['artwork']]);
        if ($values === $ordinary && $media === []) {
            return $current;
        }
        abort_if($expectedVersion >= 9007199254740990, 503);
        $version = $expectedVersion + 1;
        $timestamp = now();
        $updated = DB::table('portal_application_settings')->where('id', 1)->where('version', $expectedVersion)
            ->update($values + $media + ['version' => $version, 'updated_at' => $timestamp]);
        abort_unless($updated === 1, 409);
        $saved = $this->current();
        $audit = $saved;
        unset($audit['version']);
        DB::table('portal_application_setting_changes')->insert([
            'actor_user_id' => $actor->getKey(),
            'previous_values' => json_encode($previous, JSON_THROW_ON_ERROR),
            'values' => json_encode($audit, JSON_THROW_ON_ERROR),
            'version' => $version,
            'created_at' => $timestamp,
        ]);

        return $saved;
    }

    private function boolean(mixed $value): bool
    {
        return match ($value) {
            true, 1, '1', 't', 'true' => true,
            false, 0, '0', 'f', 'false' => false,
            default => abort(503, 'Application settings are unavailable.'),
        };
    }
}
