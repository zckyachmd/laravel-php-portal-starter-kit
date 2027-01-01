<?php

namespace App\Services\Realtime\Reverb;

use App\Services\Realtime\Invalidation;
use Laravel\Reverb\Contracts\Connection;
use Laravel\Reverb\Protocols\Pusher\Exceptions\InvalidOrigin;
use Laravel\Reverb\Protocols\Pusher\Server;

final class OriginRestrictedServer extends Server
{
    protected function verifyOrigin(Connection $connection): void
    {
        parent::verifyOrigin($connection);

        if (! Invalidation::enabled() || $connection->origin() !== config('app.url')) {
            throw new InvalidOrigin;
        }
    }
}
