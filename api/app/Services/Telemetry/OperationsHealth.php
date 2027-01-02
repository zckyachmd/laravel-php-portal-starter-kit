<?php

namespace App\Services\Telemetry;

use App\Jobs\OperationsQueueHeartbeat;
use App\Services\Settings\RuntimeSettings;
use App\Settings\OperationsSettings;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

final class OperationsHealth
{
    private const FRESH_SECONDS = 300;

    private const SCHEDULER_DELAY_SECONDS = 120;

    public function __construct(private readonly OperationsTelemetry $telemetry) {}

    public function probe(): void
    {
        if (! $this->telemetry->enabled()) {
            return;
        }
        $this->probeDatabase();
        try {
            if (config('queue.default') === 'database') {
                $id = DB::transaction(function (): ?string {
                    DB::table('operation_health')->insertOrIgnore(['service' => 'Queue']);
                    $row = DB::table('operation_health')->where('service', 'Queue')->lockForUpdate()->firstOrFail();
                    // One outstanding heartbeat; never accumulate scheduled jobs when no worker is running.
                    $key = $this->fingerprint('Queue');
                    if ($row->probe_key === $key) {
                        $requested = $row->requested_at === null ? null : CarbonImmutable::parse($row->requested_at);
                        if ($requested !== null && $requested->greaterThan(now()->subSeconds(50))) {
                            return null;
                        }
                        if ($row->probe_id !== null && ($requested === null || $requested->greaterThan(now()->subSeconds(self::FRESH_SECONDS)) || $this->heartbeatStillQueued($row->probe_id, $requested))) {
                            return null;
                        }
                    }
                    $id = (string) Str::uuid7();
                    DB::table('operation_health')->where('service', 'Queue')->update(['probe_id' => $id, 'probe_key' => $key, 'requested_at' => now()]);

                    return $id;
                });
                if ($id !== null) {
                    try {
                        Bus::dispatch(new OperationsQueueHeartbeat($id));
                    } catch (Throwable) {
                        DB::table('operation_health')->where('service', 'Queue')->where('probe_id', $id)->update(['probe_id' => null, 'status' => 'unavailable', 'checked_at' => now()]);
                    }
                }
            }
            $mailer = config('mail.default');
            if ($this->configured('Mail') && is_string($mailer) && config('mail.mailers.'.$mailer.'.transport') === 'smtp' && ! filled(config('mail.mailers.'.$mailer.'.url'))) {
                $this->transport('Mail', config('mail.mailers.'.$mailer.'.host'), config('mail.mailers.'.$mailer.'.port'));
            }
            if ($this->configured('WebSocket')) {
                $this->transport('WebSocket', config('broadcasting.connections.reverb.options.host'), config('broadcasting.connections.reverb.options.port'));
            }
        } catch (Throwable) {
            // No boot-time work, credentials, endpoint metadata, external calls or raw errors.
        }
    }

    private function heartbeatStillQueued(string $id, CarbonImmutable $requested): bool
    {
        // This probe is dispatched only on Laravel's database queue. An old
        // reservation is still work in flight; only a missing job may be replaced.
        $connection = config('queue.connections.database.connection');
        $table = config('queue.connections.database.table');
        $queue = config('queue.connections.database.queue');
        if (! Str::isUuid($id) || ! is_string($table) || ! is_string($queue)) {
            return true;
        }

        return DB::connection($connection)->table($table)->useWritePdo()
            ->where('queue', $queue)
            ->where('created_at', '>=', $requested->getTimestamp())
            ->where('payload', 'like', '%OperationsQueueHeartbeat%')
            ->where('payload', 'like', '%'.$id.'%')
            ->exists();
    }

    private function probeDatabase(): void
    {
        try {
            $key = $this->fingerprint('Database');
            if ($this->recent('Database', $key)) {
                return;
            }
            try {
                // Use the primary application connection, never an arbitrary endpoint.
                $row = DB::connection()->selectOne('SELECT 1 AS probe', [], false);
                $status = (int) ($row->probe ?? 0) === 1 ? 'available' : 'degraded';
            } catch (Throwable) {
                $status = 'degraded';
            }
            $this->record('Database', $status, $key);
        } catch (Throwable) {
            // When the primary store is down, a failed sample may not be persistable.
        }
    }

    /** Invoked only by the successful native scheduled event, not by a manual probe command. */
    public function recordSchedulerRun(): void
    {
        if (! $this->telemetry->enabled() || ! $this->configured('Scheduler')) {
            return;
        }
        try {
            $this->record('Scheduler', 'healthy', $this->fingerprint('Scheduler'));
        } catch (Throwable) {
            // A scheduler stamp is evidence only when it can actually be recorded.
        }
    }

    public function completeHeartbeat(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $row = DB::table('operation_health')->where('service', 'Queue')->where('probe_id', $id)->lockForUpdate()->first();
            if ($row === null) {
                return;
            }
            $enabled = $this->telemetry->enabled() && $row->probe_key === $this->fingerprint('Queue');
            $status = $enabled && CarbonImmutable::parse($row->requested_at)->greaterThanOrEqualTo(now()->subSeconds(120)) ? 'healthy' : ($enabled ? 'degraded' : 'unavailable');
            DB::table('operation_health')->where('service', 'Queue')->where('probe_id', $id)->update(['probe_id' => null, 'status' => $status, 'checked_at' => $enabled ? now() : null]);
        });
    }

    private function configured(string $service): bool
    {
        return match ($service) {
            'Database' => true,
            'Scheduler' => config('operations.health_scheduler_expected') === true,
            'Queue' => in_array(config('queue.default'), ['database', 'redis', 'sqs', 'beanstalkd'], true),
            'Mail' => ! in_array(config('mail.default'), ['array', 'log', null], true),
            'WebSocket' => config('broadcasting.default') === 'reverb',
            default => false,
        };
    }

    /** Only deployment-managed Compose service identities and loopback are probeable. */
    public static function transportAllowed(string $service, mixed $host, mixed $port): bool
    {
        if (! in_array($service, ['Mail', 'WebSocket'], true) || ! is_numeric($port) || (string) (int) $port !== (string) $port || (int) $port < 1 || (int) $port > 65535) {
            return false;
        }
        if (in_array($host, ['127.0.0.1', '::1', 'localhost'], true)) {
            return true;
        }

        $topology = config('operations.health_compose_topology');

        return $service === 'Mail'
            ? $topology === 'dev' && $host === 'mailpit' && (int) $port === 1025
            : in_array($topology, ['dev', 'production'], true) && $host === 'reverb' && (int) $port === 8080;
    }

    private function transport(string $service, mixed $host, mixed $port): void
    {
        // No SMTP message, WebSocket handshake, credentials or external probe.
        // Exact Compose service identities are permitted only in the managed topology.
        if (! self::transportAllowed($service, $host, $port) || ! is_string($host)) {
            return;
        }
        $key = $this->fingerprint($service);
        if ($this->recent($service, $key)) {
            return;
        }
        $address = $host === 'localhost' ? '127.0.0.1' : $host;
        if (in_array($host, ['mailpit', 'reverb'], true)) {
            // Resolve once and connect to that numeric private bridge address. A DNS
            // answer outside the Compose private address space is never contacted.
            $address = gethostbyname($host);
            if (! self::privateBridgeAddress($address)) {
                $this->record($service, 'degraded', $key);

                return;
            }
        }
        $endpoint = 'tcp://'.($address === '::1' ? '[::1]' : $address).':'.(int) $port;
        $socket = @stream_socket_client($endpoint, $errno, $message, .3);
        $status = is_resource($socket) ? 'available' : 'degraded';
        if (is_resource($socket)) {
            fclose($socket);
        }
        $this->record($service, $status, $key);
    }

    public static function privateBridgeAddress(string $address): bool
    {
        if (filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) === false) {
            return false;
        }
        $octets = explode('.', $address);

        return $octets[0] === '10'
            || ($octets[0] === '172' && (int) $octets[1] >= 16 && (int) $octets[1] <= 31)
            || ($octets[0] === '192' && $octets[1] === '168');
    }

    private function recent(string $service, string $key): bool
    {
        $previous = DB::table('operation_health')->where('service', $service)->first();

        return $previous !== null && $previous->probe_key === $key && $previous->checked_at !== null
            && CarbonImmutable::parse($previous->checked_at)->greaterThan(now()->subSeconds(50));
    }

    private function record(string $service, string $status, string $key): void
    {
        DB::table('operation_health')->upsert(
            ['service' => $service, 'status' => $status, 'checked_at' => now(), 'probe_key' => $key],
            ['service'], ['status', 'checked_at', 'probe_key'],
        );
    }

    private function fingerprint(string $service): string
    {
        // Internal comparison only; never persist or return the endpoint itself.
        $mailer = config('mail.default');
        $connection = config('database.default');
        $topology = config('operations.health_compose_topology');
        $parts = match ($service) {
            'Database' => is_string($connection) ? [$connection, config('database.connections.'.$connection.'.driver'), config('database.connections.'.$connection.'.host'), config('database.connections.'.$connection.'.port'), config('database.connections.'.$connection.'.database')] : [],
            'Scheduler' => [config('operations.health_scheduler_expected')],
            'Queue' => [config('queue.default')],
            'Mail' => is_string($mailer) ? [$mailer, config('mail.mailers.'.$mailer.'.transport'), filled(config('mail.mailers.'.$mailer.'.url')), config('mail.mailers.'.$mailer.'.host'), config('mail.mailers.'.$mailer.'.port'), $topology] : [],
            'WebSocket' => [config('broadcasting.default'), config('broadcasting.connections.reverb.options.host'), config('broadcasting.connections.reverb.options.port'), $topology],
            default => [],
        };

        return hash_hmac('sha256', json_encode([$service, $parts], JSON_THROW_ON_ERROR), (string) config('app.key'));
    }

    /** @return list<array{service:string,status:string,checked_at:?string}> */
    public function report(): array
    {
        $items = [['service' => 'API', 'status' => 'available', 'checked_at' => now()->toIso8601String()]];
        try {
            $enabled = app(RuntimeSettings::class)->read(OperationsSettings::class)->analytics_enabled;
            $rows = $enabled ? DB::table('operation_health')->useWritePdo()->get()->keyBy('service') : collect();
        } catch (Throwable) {
            $rows = collect();
        }
        foreach (['Database', 'Queue', 'Scheduler', 'Mail', 'WebSocket'] as $service) {
            $configured = ($enabled ?? true) && $this->configured($service);
            $row = $rows->get($service);
            $checked = $row?->checked_at === null ? null : CarbonImmutable::parse($row->checked_at, 'UTC');
            $fresh = $row !== null && $row->probe_key === $this->fingerprint($service) && $checked !== null && $checked->greaterThanOrEqualTo(now()->subSeconds(self::FRESH_SECONDS)) && $checked->lessThanOrEqualTo(now());
            $status = $fresh ? $row->status : 'unavailable';
            if ($service === 'Scheduler' && $fresh && $checked->lessThan(now()->subSeconds(self::SCHEDULER_DELAY_SECONDS))) {
                $status = 'degraded';
            }
            $items[] = ['service' => $service, 'status' => ! $configured ? 'not_configured' : $status, 'checked_at' => $configured && $row?->probe_key === $this->fingerprint($service) ? $checked?->toIso8601String() : null];
        }

        return $items;
    }
}
