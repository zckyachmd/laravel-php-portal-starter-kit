<?php

namespace App\Services\Mail;

use RuntimeException;

final class TransactionalMail
{
    /** Configuration capability only; never probes or sends mail. */
    public function available(bool $allowTestTransport = true, ?string $mailer = null): bool
    {
        $mailer ??= config('mail.default');
        if (! is_string($mailer) || $mailer === '') {
            return false;
        }
        $transport = config('mail.mailers.'.$mailer.'.transport');
        if ($allowTestTransport && app()->environment('testing') && $transport === 'array') {
            return true;
        }
        if ($transport !== 'smtp') {
            return false;
        }
        $smtp = config('mail.mailers.'.$mailer);
        if (! is_array($smtp)) {
            return false;
        }
        $host = $smtp['host'] ?? null;
        $port = filter_var($smtp['port'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]);
        $timeout = $smtp['timeout'] ?? null;
        $scheme = $smtp['scheme'] ?? null;
        if (! is_string($host) || $host === '' || preg_match('/[\s\/:]/', $host) === 1 && filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) === false
            || $port === false || ! is_int($timeout) || $timeout < 1 || $timeout > 10
            || ! in_array($scheme, [null, 'smtp', 'smtps'], true)
            || filled($smtp['url'] ?? null)
            || filter_var(config('mail.from.address'), FILTER_VALIDATE_EMAIL) === false) {
            return false;
        }
        if (app()->environment('production') && (($smtp['require_tls'] ?? false) !== true
            || ($smtp['verify_peer'] ?? true) !== true)) {
            return false;
        }
        $queue = config('queue.default');
        $retryAfter = is_string($queue) ? config('queue.connections.'.$queue.'.retry_after') : null;

        return ($queue === 'sync' && ! app()->environment('production'))
            || (is_int($retryAfter) && $retryAfter > 30);
    }

    public function ensureAvailable(): void
    {
        abort_unless($this->available(), 503, 'Email delivery is temporarily unavailable.');
    }

    /** Last line of defense, including queued or explicitly named mailers. */
    public function assertDelivery(?string $mailer): void
    {
        if ($mailer === null || ! $this->available(mailer: $mailer)) {
            throw new RuntimeException('Email delivery is temporarily unavailable.');
        }
    }
}
