<?php

namespace App\Modules;

use App\Installation\InstallationProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;
use RuntimeException;

final class NavigationCatalogActivation
{
    public function apply(): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Navigation catalogue activation requires a transaction.');
        $mode = app(InstallationProfile::class)->verifyMarker();
        $legacy = new LegacyAccessNavigationRegistry;
        $target = new ActivatedAccessNavigationRegistry;
        $oldValidator = new NavigationTree($legacy);
        $newValidator = new NavigationTree($target);
        $row = DB::table('portal_navigation_settings')->useWritePdo()->where('id', 1)->lockForUpdate()->first();
        throw_if($row === null, RuntimeException::class, 'Navigation settings are missing.');
        $version = (int) $row->version;
        throw_if($version < 1 || $version >= 9007199254740990, RuntimeException::class, 'Navigation revision is unavailable.');
        $nextVersion = $version + 1;
        throw_if(DB::table('portal_navigation_changes')->where('version', '>=', $nextVersion)->exists()
            || DB::table('portal_navigation_catalog_changes')->exists(), RuntimeException::class, 'Unexpected navigation audit revision; review required.');
        $source = $row->navigation === null ? $legacy->defaults() : json_decode((string) $row->navigation, true, 16, JSON_THROW_ON_ERROR);
        throw_unless(is_array($source), RuntimeException::class, 'Previous navigation is invalid.');
        // Validate the complete historical tree, including protected nodes, before any transformation.
        $before = $oldValidator->validate($source);
        $targetDefaults = array_column($target->defaults(), null, 'id');
        $after = array_map(function (array $node) use ($targetDefaults): array {
            if (in_array($node['id'], ['teams', 'roles', 'users'], true)) {
                // These are the only changed persisted protected presentation fields.
                $node['shown'] = $targetDefaults[$node['id']]['shown'];
            }

            return $node;
        }, $before);
        $after = $newValidator->validate($after);
        throw_if($before === $after, RuntimeException::class, 'Expected catalogue activation was not found.');
        if ($row->navigation === null) {
            throw_unless($after === $newValidator->validate($target->defaults()), RuntimeException::class, 'Default catalogue mapping differs.');
        }
        $timestamp = now();
        $encoded = $row->navigation === null ? null : json_encode($after, JSON_THROW_ON_ERROR);
        $changed = DB::table('portal_navigation_settings')->where('id', 1)->where('version', $version)->update([
            'version' => $nextVersion, 'navigation' => $encoded, 'updated_at' => $timestamp,
        ]);
        throw_unless($changed === 1, RuntimeException::class, 'Navigation changed during catalogue activation.');
        DB::table('portal_navigation_catalog_changes')->insert([
            'id' => (string) Str::uuid7(), 'actor_kind' => 'system', 'source' => 'activate_access_modules_v2',
            'previous_version' => $version, 'version' => $nextVersion, 'teams_mode' => $mode->value,
            'previous_navigation' => json_encode($before, JSON_THROW_ON_ERROR),
            'navigation' => json_encode($after, JSON_THROW_ON_ERROR), 'created_at' => $timestamp,
        ]);
    }
}
