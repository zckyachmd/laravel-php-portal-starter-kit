<?php

namespace App\Jobs;

use App\Services\Notifications\Push\BrowserPushDelivery;
use App\Services\Notifications\PushSubscriptions;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class SendAccountPushTest implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 10;

    public function __construct(public string $noticeId, public string $registrationId)
    {
        $this->onConnection('database')->onQueue('default')->beforeCommit();
    }

    public function handle(PushSubscriptions $subscriptions, BrowserPushDelivery $delivery): void
    {
        $subscriptions->deliverTest($this->noticeId, $this->registrationId, $delivery);
    }
}
