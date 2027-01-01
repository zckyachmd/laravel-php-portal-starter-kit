<?php

namespace App\Services\Realtime\Reverb;

use Laravel\Reverb\Contracts\Connection;
use Laravel\Reverb\Protocols\Pusher\EventHandler;

final class PrivateChannelEventHandler extends EventHandler
{
    public function subscribe(Connection $connection, string $channel, ?string $auth = null, ?string $data = null): void
    {
        if (preg_match('/\Aprivate-portal\.[a-f0-9]{64}\z/D', $channel) !== 1 || $auth === null || $data !== null) {
            $this->sendSubscriptionError($connection, $channel, 'InvalidChannel', 'Private portal channel required');

            return;
        }

        parent::subscribe($connection, $channel, $auth, $data);
    }
}
