<?php

namespace App\Modules;

use App\Installation\InstallationProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;
use RuntimeException;

final class OperationsNavigationActivation
{
    public function apply(): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $mode = app(InstallationProfile::class)->verifyMarker();
        $old = new UnifiedAuthenticationNavigationRegistry;
        $target = new OperationsNavigationRegistry;
        $row = DB::table('portal_navigation_settings')->where('id', 1)->lockForUpdate()->firstOrFail();
        $version = (int) $row->version;
        throw_if($version < 3 || $version >= 9007199254740990, RuntimeException::class, 'Navigation revision unavailable.');
        $history = DB::table('portal_navigation_catalog_changes')->useWritePdo();
        throw_unless((clone $history)->where('source', 'unify_authentication_navigation_v3')->where('teams_mode', $mode->value)->where('version', '<=', $version)->count() === 1, RuntimeException::class, 'Prior navigation audit is required.');
        throw_if((clone $history)->where('source', 'activate_operations_navigation_v4')->exists() || (clone $history)->where('version', '>', $version)->exists() || DB::table('portal_navigation_changes')->where('version', '>', $version)->exists(), RuntimeException::class, 'Unexpected navigation history.');
        $source = $row->navigation === null ? $old->defaults() : json_decode((string) $row->navigation, true, 16, JSON_THROW_ON_ERROR);
        throw_unless(is_array($source), RuntimeException::class, 'Invalid prior navigation.');
        $before = (new NavigationTree($old))->validate($source);
        $added = array_values(array_filter($target->defaults(), fn (array $node): bool => in_array($node['id'], ['operations', 'logs', 'analytics'], true)));
        $added[0]['position'] = count(array_filter($before, fn (array $node): bool => $node['parent_id'] === null));
        $after = (new NavigationTree($target))->validate([...$before, ...$added]);
        $now = now();
        $changed = DB::table('portal_navigation_settings')->where('id', 1)->where('version', $version)->update(['version' => $version + 1, 'navigation' => $row->navigation === null ? null : json_encode($after, JSON_THROW_ON_ERROR), 'updated_at' => $now]);
        throw_unless($changed === 1, RuntimeException::class, 'Navigation changed.');
        $history->insert(['id' => (string) Str::uuid7(), 'actor_kind' => 'system', 'source' => 'activate_operations_navigation_v4', 'previous_version' => $version, 'version' => $version + 1, 'teams_mode' => $mode->value, 'previous_navigation' => json_encode($before, JSON_THROW_ON_ERROR), 'navigation' => json_encode($after, JSON_THROW_ON_ERROR), 'created_at' => $now]);
    }
}
