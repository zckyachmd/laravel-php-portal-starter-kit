<?php

namespace App\Services\Modules;

use App\Models\User;
use App\Services\Audit\SettingsActivity;
use App\Services\Settings\RuntimeSettings;
use App\Settings\NavigationSettings as NavigationPolicy;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use JsonException;
use LogicException;

/** @phpstan-import-type Node from NavigationTree */
final class NavigationSettings
{
    public function __construct(private readonly ModuleRegistry $registry, private readonly NavigationTree $tree, private readonly RuntimeSettings $runtime) {}

    /** @return array{version:int,navigation:list<Node>} */
    public function current(bool $lock = false): array
    {
        // Both values come from one statement. A concurrent committed change
        // cannot pair a previous tree with another revision.
        if ($lock) {
            throw_unless(DB::transactionLevel() > 0, LogicException::class);
            $this->runtime->revision('navigation', true);
        }
        $row = DB::table('settings_revisions as revision')->useWritePdo()
            ->crossJoin('settings as property')
            ->where('revision.domain', 'navigation')
            ->where('property.group', NavigationPolicy::group())->where('property.name', 'tree')
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('settings as extra')
                ->where('extra.group', NavigationPolicy::group())->where('extra.name', '!=', 'tree'))
            ->first(['revision.version', 'revision.recovery_epoch', 'revision.invitation_epoch', 'property.payload', 'property.locked']);
        abort_unless($row !== null && ! (bool) $row->locked, 503, 'Navigation settings are unavailable.');
        $version = (int) $row->version;
        $counters = [$version, (int) $row->recovery_epoch, (int) $row->invitation_epoch];
        abort_unless(min($counters) >= 1 && max($counters) <= RuntimeSettings::MAX_VERSION, 503, 'Navigation settings are unavailable.');
        try {
            $decoded = json_decode((string) $row->payload, true, 16, JSON_THROW_ON_ERROR);
            $value = $decoded === null ? $this->registry->defaults() : $decoded;
            abort_unless(is_array($value), 503, 'Navigation settings are unavailable.');
            $tree = $this->tree->validate($value);
        } catch (JsonException|ValidationException) {
            abort(503, 'Navigation settings are unavailable.');
        }

        return ['version' => $version, 'navigation' => $tree];
    }

    /** @param array<mixed> $input
     * @return array{version:int,navigation:list<Node>}
     */
    public function change(User $actor, int $version, array $input): array
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Navigation update requires a transaction.');
        $old = $this->current(lock: true);
        abort_unless($old['version'] === $version, 409, 'Navigation changed. Reload the current settings.');
        $navigation = $this->tree->validate($input);
        $lockedIds = fn (array $nodes): array => array_column(array_filter($nodes, fn (array $node): bool => $node['locked']), 'id');
        if ($lockedIds($old['navigation']) !== $lockedIds($navigation)) {
            throw ValidationException::withMessages(['navigation' => ['The protected navigation order cannot be changed.']]);
        }
        if ($old['navigation'] === $navigation) {
            return $old;
        }
        abort_if($version >= RuntimeSettings::MAX_VERSION, 503, 'Navigation settings are unavailable.');
        $next = $this->runtime->advance('navigation', $version);
        $this->runtime->save($this->runtime->read(NavigationPolicy::class), ['tree' => $navigation]);
        app(SettingsActivity::class)->navigation($actor, $next);

        return ['version' => $next, 'navigation' => $navigation];
    }
}
