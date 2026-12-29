<?php

namespace App\Modules;

use App\Installation\InstallationProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;
use RuntimeException;

final class AuthenticationNavigationConsolidation
{
    public function apply(): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Authentication navigation consolidation requires a transaction.');
        $mode = app(InstallationProfile::class)->verifyMarker();
        $legacy = new ActivatedAccessNavigationRegistry;
        $target = new UnifiedAuthenticationNavigationRegistry;
        $oldValidator = new NavigationTree($legacy);
        $newValidator = new NavigationTree($target);
        $row = DB::table('portal_navigation_settings')->useWritePdo()->where('id', 1)->lockForUpdate()->first();
        throw_if($row === null, RuntimeException::class, 'Navigation settings are missing.');
        $version = (int) $row->version;
        throw_if($version < 2 || $version >= 9007199254740990, RuntimeException::class, 'Navigation revision is unavailable.');
        $nextVersion = $version + 1;
        $audit = DB::table('portal_navigation_catalog_changes')->useWritePdo();
        throw_unless((clone $audit)->where('source', 'activate_access_modules_v2')->where('actor_kind', 'system')->where('teams_mode', $mode->value)->where('version', '<=', $version)->count() === 1, RuntimeException::class, 'Previous catalogue activation audit is missing; review required.');
        throw_if((clone $audit)->where('source', 'unify_authentication_navigation_v3')->exists()
            || (clone $audit)->where('version', '>=', $nextVersion)->exists()
            || DB::table('portal_navigation_changes')->where('version', '>=', $nextVersion)->exists(), RuntimeException::class, 'Unexpected navigation audit revision; review required.');
        $source = $row->navigation === null ? $legacy->defaults() : json_decode((string) $row->navigation, true, 16, JSON_THROW_ON_ERROR);
        throw_unless(is_array($source), RuntimeException::class, 'Previous navigation is invalid.');
        $before = $oldValidator->validate($source);
        $removed = array_column($before, null, 'id')['settings-access-registration'];
        $after = [];
        foreach ($before as $node) {
            if ($node['id'] === $removed['id']) {
                continue;
            }
            // Normalize only the removed protected anchor's following siblings.
            if ($node['parent_id'] === $removed['parent_id'] && $node['position'] > $removed['position']) {
                $node['position']--;
            }
            $after[] = $node;
        }
        $after = $newValidator->validate($after);
        throw_unless(count($after) === count($before) - 1, RuntimeException::class, 'Expected catalogue consolidation was not found.');
        if ($row->navigation === null) {
            throw_unless($after === $newValidator->validate($target->defaults()), RuntimeException::class, 'Default catalogue mapping differs.');
        }
        $timestamp = now();
        $encoded = $row->navigation === null ? null : json_encode($after, JSON_THROW_ON_ERROR);
        $changed = DB::table('portal_navigation_settings')->where('id', 1)->where('version', $version)->update([
            'version' => $nextVersion, 'navigation' => $encoded, 'updated_at' => $timestamp,
        ]);
        throw_unless($changed === 1, RuntimeException::class, 'Navigation changed during catalogue consolidation.');
        $audit->insert([
            'id' => (string) Str::uuid7(), 'actor_kind' => 'system', 'source' => 'unify_authentication_navigation_v3',
            'previous_version' => $version, 'version' => $nextVersion, 'teams_mode' => $mode->value,
            'previous_navigation' => json_encode($before, JSON_THROW_ON_ERROR),
            'navigation' => json_encode($after, JSON_THROW_ON_ERROR), 'created_at' => $timestamp,
        ]);
    }
}
