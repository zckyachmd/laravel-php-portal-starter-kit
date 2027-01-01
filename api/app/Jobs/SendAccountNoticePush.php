<?php

namespace App\Jobs;

use App\Services\Notifications\Push\BrowserPushDelivery;
use App\Services\Notifications\PushSubscriptions;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class SendAccountNoticePush implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 28;

    public function __construct(public string $noticeId)
    {
        $this->onConnection('database')->onQueue('default');
    }

    public function handle(PushSubscriptions $subscriptions, BrowserPushDelivery $delivery): void
    {
        $subscriptions->deliverNotice($this->noticeId, $delivery);
    }
}
