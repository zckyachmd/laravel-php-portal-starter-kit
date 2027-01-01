<?php

namespace App\Services\Chat\Crypto;

use Throwable;

/** Operator-provisioned external JSON file only; no request path, env key material or APP_KEY fallback. */
final class ChatFileKeySource implements ChatKeySource
{
    private const MAX_BYTES = 16384;

    public function ring(): ?ChatKeyRing
    {
        $path = config('chat.key_file');
        if (! is_string($path) || ! str_starts_with($path, '/') || str_contains($path, "\0")) {
            return null;
        }
        $actual = @realpath($path);
        $project = realpath(base_path());
        if ($actual !== $path || $project === false || $actual === $project || str_starts_with($actual, $project.'/')
            || ((is_file(dirname($project).'/.git') || is_dir(dirname($project).'/.git')) && str_starts_with($actual, dirname($project).'/'))) {
            return null;
        }
        $before = @lstat($actual);
        if (! is_array($before) || ($before['mode'] & 0170000) !== 0100000 || ($before['mode'] & 0077) !== 0 || $before['size'] < 1 || $before['size'] > self::MAX_BYTES) {
            return null;
        }
        $handle = @fopen($actual, 'rb');
        if ($handle === false) {
            return null;
        }
        try {
            $opened = @fstat($handle);
            if (! is_array($opened) || ($opened['mode'] & 0170000) !== 0100000 || ($opened['mode'] & 0077) !== 0
                || $opened['ino'] !== $before['ino'] || $opened['dev'] !== $before['dev']) {
                return null;
            }
            $raw = @stream_get_contents($handle, self::MAX_BYTES + 1);
            if (! is_string($raw) || $raw === '' || strlen($raw) > self::MAX_BYTES) {
                return null;
            }
            $secret = json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
            if (! is_array($secret) || count($secret) !== 3 || ! is_string($secret['namespace'] ?? null)
                || ! is_string($secret['active_key_version'] ?? null) || ! is_array($secret['keys'] ?? null)) {
                return null;
            }

            return ChatKeyRing::fromSecretSource($secret['namespace'], $secret['active_key_version'], $secret['keys']);
        } catch (Throwable) {
            // Never include file path/material/parse failure in response, logs or prior exception.
            return null;
        } finally {
            fclose($handle);
        }
    }
}
