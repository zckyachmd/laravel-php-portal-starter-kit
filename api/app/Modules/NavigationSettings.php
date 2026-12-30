<?php

namespace App\Modules;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use JsonException;
use LogicException;

/** @phpstan-import-type Node from NavigationTree */
final class NavigationSettings
{
    public function __construct(private readonly ModuleRegistry $registry, private readonly NavigationTree $tree) {}

    /** @return array{version:int,navigation:list<Node>} */
    public function current(bool $lock = false): array
    {
        $query = DB::table('portal_navigation_settings')->useWritePdo()->where('id', 1);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null, 503, 'Navigation settings are unavailable.');
        $version = (int) $row->version;
        abort_unless($version >= 1 && $version < 9007199254740991, 503, 'Navigation settings are unavailable.');
        try {
            $value = $row->navigation === null ? $this->registry->defaults() : json_decode((string) $row->navigation, true, 16, JSON_THROW_ON_ERROR);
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
        abort_if($version >= 9007199254740990, 503, 'Navigation settings are unavailable.');
        $next = $version + 1;
        $timestamp = now();
        $encoded = json_encode($navigation, JSON_THROW_ON_ERROR);
        $changed = DB::table('portal_navigation_settings')->where('id', 1)->where('version', $version)
            ->update(['version' => $next, 'navigation' => $encoded, 'updated_at' => $timestamp]);
        abort_unless($changed === 1, 409, 'Navigation changed. Reload the current settings.');
        DB::table('portal_navigation_changes')->insert([
            'id' => (string) Str::uuid7(), 'actor_user_id' => $actor->getKey(), 'version' => $next,
            'previous_navigation' => json_encode($old['navigation'], JSON_THROW_ON_ERROR),
            'navigation' => $encoded, 'created_at' => $timestamp,
        ]);

        return ['version' => $next, 'navigation' => $navigation];
    }
}
