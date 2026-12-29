<?php

namespace App\Services\Telemetry;

use App\Jobs\OperationsQueueHeartbeat;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

final class OperationsHealth
{
    private const FRESH_SECONDS = 300;

    public function __construct(private readonly OperationsTelemetry $telemetry) {}

    public function probe(): void
    {
        if (! $this->telemetry->enabled()) {
            return;
        }
        try {
            if (config('queue.default') === 'database') {
                $id = DB::transaction(function (): ?string {
                    DB::table('portal_operations_health')->insertOrIgnore(['service' => 'Queue']);
                    $row = DB::table('portal_operations_health')->where('service', 'Queue')->lockForUpdate()->firstOrFail();
                    // One outstanding heartbeat; never accumulate scheduled jobs when no worker is running.
                    $key = $this->fingerprint('Queue');
                    if ($row->probe_key === $key && ($row->probe_id !== null || ($row->requested_at !== null && CarbonImmutable::parse($row->requested_at)->greaterThan(now()->subSeconds(50))))) {
                        return null;
                    }
                    $id = (string) Str::uuid7();
                    DB::table('portal_operations_health')->where('service', 'Queue')->update(['probe_id' => $id, 'probe_key' => $key, 'requested_at' => now()]);

                    return $id;
                });
                if ($id !== null) {
                    try {
                        Bus::dispatch(new OperationsQueueHeartbeat($id));
                    } catch (Throwable) {
                        DB::table('portal_operations_health')->where('service', 'Queue')->where('probe_id', $id)->update(['probe_id' => null, 'status' => 'unavailable', 'checked_at' => now()]);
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

    public function completeHeartbeat(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $row = DB::table('portal_operations_health')->where('service', 'Queue')->where('probe_id', $id)->lockForUpdate()->first();
            if ($row === null) {
                return;
            }
            $enabled = $this->telemetry->enabled() && $row->probe_key === $this->fingerprint('Queue');
            $status = $enabled && CarbonImmutable::parse($row->requested_at)->greaterThanOrEqualTo(now()->subSeconds(120)) ? 'healthy' : ($enabled ? 'degraded' : 'unavailable');
            DB::table('portal_operations_health')->where('service', 'Queue')->where('probe_id', $id)->update(['probe_id' => null, 'status' => $status, 'checked_at' => $enabled ? now() : null]);
        });
    }

    private function configured(string $service): bool
    {
        return match ($service) {
            'Queue' => in_array(config('queue.default'), ['database', 'redis', 'sqs', 'beanstalkd'], true),
            'Mail' => ! in_array(config('mail.default'), ['array', 'log', null], true),
            'WebSocket' => config('broadcasting.default') === 'reverb',
            default => false,
        };
    }

    private function transport(string $service, mixed $host, mixed $port): void
    {
        // Only local transport reachability; no SMTP message, WebSocket handshake,
        // credentials or external probe. A TCP connect proves reachability, not health.
        if (! in_array($host, ['127.0.0.1', '::1', 'localhost'], true) || ! is_numeric($port) || (int) $port < 1 || (int) $port > 65535) {
            return;
        }
        $key = $this->fingerprint($service);
        $previous = DB::table('portal_operations_health')->where('service', $service)->first();
        if ($previous !== null && $previous->probe_key === $key && $previous->checked_at !== null && CarbonImmutable::parse($previous->checked_at)->greaterThan(now()->subSeconds(50))) {
            return;
        }
        $endpoint = 'tcp://'.($host === '::1' ? '[::1]' : ($host === 'localhost' ? '127.0.0.1' : $host)).':'.(int) $port;
        $socket = @stream_socket_client($endpoint, $errno, $message, .3);
        $status = is_resource($socket) ? 'available' : 'degraded';
        if (is_resource($socket)) {
            fclose($socket);
        }
        DB::table('portal_operations_health')->upsert(['service' => $service, 'status' => $status, 'checked_at' => now(), 'probe_key' => $key], ['service'], ['status', 'checked_at', 'probe_key']);
    }

    private function fingerprint(string $service): string
    {
        // Internal comparison only; never persist or return the endpoint itself.
        $mailer = config('mail.default');
        $parts = match ($service) {
            'Queue' => [config('queue.default')],
            'Mail' => is_string($mailer) ? [$mailer, config('mail.mailers.'.$mailer.'.transport'), filled(config('mail.mailers.'.$mailer.'.url')), config('mail.mailers.'.$mailer.'.host'), config('mail.mailers.'.$mailer.'.port')] : [],
            'WebSocket' => [config('broadcasting.default'), config('broadcasting.connections.reverb.options.host'), config('broadcasting.connections.reverb.options.port')],
            default => [],
        };

        return hash_hmac('sha256', json_encode([$service, $parts], JSON_THROW_ON_ERROR), (string) config('app.key'));
    }

    /** @return list<array{service:string,status:string,checked_at:?string}> */
    public function report(): array
    {
        $items = [['service' => 'API', 'status' => 'available', 'checked_at' => now()->toIso8601String()]];
        try {
            $rows = $this->telemetry->enabled() ? DB::table('portal_operations_health')->useWritePdo()->get()->keyBy('service') : collect();
        } catch (Throwable) {
            $rows = collect();
        }
        foreach (['Queue', 'Mail', 'WebSocket'] as $service) {
            $configured = $this->configured($service);
            $row = $rows->get($service);
            $checked = $row?->checked_at === null ? null : CarbonImmutable::parse($row->checked_at, 'UTC');
            $fresh = $row !== null && $row->probe_key === $this->fingerprint($service) && $checked !== null && $checked->greaterThanOrEqualTo(now()->subSeconds(self::FRESH_SECONDS));
            $items[] = ['service' => $service, 'status' => ! $configured ? 'not_configured' : ($fresh ? $row->status : 'unavailable'), 'checked_at' => $configured && $row?->probe_key === $this->fingerprint($service) ? $checked?->toIso8601String() : null];
        }

        return $items;
    }
}
