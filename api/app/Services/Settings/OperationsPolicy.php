<?php

namespace App\Services\Settings;

use App\Models\User;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use App\Services\Operations\OperationsExports;
use App\Settings\OperationsSettings;
use Illuminate\Support\Facades\DB;

final class OperationsPolicy
{
    public const VIEW = 'settings.operations.view';

    public const MANAGE = 'settings.operations.manage';

    public function __construct(private readonly RuntimeSettings $runtime) {}

    /** @return array<string,mixed> */
    public function current(bool $lock = false): array
    {
        $clock = $this->runtime->revision('operations', $lock);
        $settings = $this->runtime->read(OperationsSettings::class);
        abort_unless($lock || $clock === $this->runtime->revision('operations'), 409, 'Operations settings changed. Reload current settings.');
        $capable = $this->exportsCapable();

        return [...$settings->toArray(), 'version' => $clock['version'], 'exports_capable' => $capable, 'exports_available' => $settings->exports_enabled && $capable];
    }

    public function exportsCapable(): bool
    {
        return ! app()->environment('production') || config('queue.default') !== 'sync';
    }

    /** @param array<string,mixed> $values @return array<string,mixed> */
    public function change(User $actor, int $expected, array $values): array
    {
        $current = $this->current(lock: true);
        abort_unless($current['version'] === $expected, 409, 'Operations settings changed. Reload current settings.');
        $before = array_intersect_key($current, $values);
        if ($before === $values) {
            return $current;
        }
        abort_if($values['exports_enabled'] && ! $current['exports_enabled'] && ! $current['exports_capable'], 422, 'Exports are unavailable in this deployment.');
        $version = $this->runtime->advance('operations', $expected);
        $this->runtime->save($this->runtime->read(OperationsSettings::class), $values);
        if ($values['export_expiry_hours'] < $current['export_expiry_hours']) {
            // Never extend an existing artifact's deadline, including on a later increase.
            $hours = (int) $values['export_expiry_hours'];
            $expression = DB::connection()->getDriverName() === 'pgsql'
                ? "created_at + ($hours * interval '1 hour')"
                : "datetime(created_at, '+$hours hours')";
            DB::table('portal_operations_exports')->whereRaw('expires_at > '.$expression)->update(['expires_at' => DB::raw($expression)]);
        }
        if (! $values['exports_enabled'] && $current['exports_enabled']) {
            $ids = DB::table('portal_operations_exports')->whereIn('state', ['queued', 'generating'])->pluck('id');
            foreach ($ids as $id) {
                app(OperationsExports::class)->fail((string) $id);
            }
        }
        $this->runtime->audit($actor, 'operations', $version, $before, $values);
        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::OperationsPolicy, $version);

        return $this->current();
    }
}
