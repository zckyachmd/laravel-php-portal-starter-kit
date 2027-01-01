<?php

use App\Enums\Installation\TeamsMode;
use App\Services\Auth\PortalSession;
use App\Services\Modules\ModuleRegistry;
use App\Services\Modules\NavigationTree;
use App\Support\Installation\ProductProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

it('preserves the canonical module catalogue and scoped navigation projections', function (): void {
    $migration = require database_path('migrations/2027_01_01_000019_create_installation_identity_table.php');
    $migration->up();
    $mode = ProductProfile::teamsMode();
    $profile = ProductProfile::current();
    DB::table('installation_identity')->insert(['id' => 1, 'product_id' => $profile['product_id'], 'teams_mode' => $mode->value, 'fingerprint_version' => 1, 'identity_fingerprint' => ProductProfile::fingerprint($profile), 'installation_id' => (string) Str::uuid7(), 'schema_contract' => $profile['schema_contract'], 'installed_at' => now()]);
    $registry = app(ModuleRegistry::class);
    $tree = app(NavigationTree::class);
    $modules = $registry->modules();
    $defaults = $registry->defaults();
    $validated = $tree->validate($defaults);
    $all = array_values(array_unique(array_merge(...array_map(fn (array $module): array => $module['permission_any_of'] ?? ($module['permission'] === null ? [] : [$module['permission']]), $modules))));
    $cases = [
        'none' => [], 'all' => $all, 'entry' => [PortalSession::ENTRY_PERMISSION],
        'roles-only' => ['roles.view'], 'team-roles-without-view' => ['teams.roles.manage'],
        'team-roles-with-view' => ['teams.roles.manage', 'teams.view'], 'team-view-only' => ['teams.view'],
        'auth-only' => ['settings.authentication.view'], 'access-only' => ['settings.access.view'],
        'audit-only' => ['audit.view'], 'activity-only' => ['activity.view'], 'analytics-only' => ['analytics.view'],
    ];
    $projections = [];
    foreach ($cases as $label => $capabilities) {
        $projections[$label] = $tree->project($validated, $capabilities);
    }
    $priorOrder = array_map(function (array $node): array {
        if ($node['id'] === 'logs') {
            $node['position'] = 0;
        }
        if ($node['id'] === 'analytics') {
            $node['position'] = 1;
        }

        return $node;
    }, $defaults);
    $prior = $tree->validate($priorOrder);
    $acceptedOrder = $registry->acceptsProtectedOrder('operations', ['logs', 'analytics', 'settings'], ['analytics', 'logs', 'settings']);

    expect($modules)->toHaveCount(10);
    expect($defaults)->toHaveCount(14);
    expect($projections['none'])->toBe([]);
    expect($projections['team-roles-without-view'])->toBe([]);
    expect($acceptedOrder)->toBeTrue();
    expect(in_array('roles', array_column($projections['team-roles-with-view'], 'id'), true))->toBe($mode === TeamsMode::TeamWorkspace);

    // Fingerprints were captured from the pre-collapse registry. They cover exact field/key ordering,
    // all default nodes, validated node order, twelve permission projections and the saved old order.
    $snapshot = ['mode' => $mode->value, 'modules' => $modules, 'defaults' => $defaults, 'validated' => $validated, 'projections' => $projections, 'prior_order' => $prior, 'accepted_order' => $acceptedOrder];
    expect(hash('sha256', json_encode($snapshot, JSON_THROW_ON_ERROR)."\n"))->toBe(match ($mode) {
        TeamsMode::TeamWorkspace => '0a7493eec6d3ee462d64c40ae4ed57f03a72b8dd83363c260f72ed9f633cbddd',
        TeamsMode::SingleWorkspace => '95d11704caeacc88ce26191496512f401b40b80fcb8732783da33bf5920dddd7',
    });
});
