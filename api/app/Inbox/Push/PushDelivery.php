<?php

namespace App\Inbox\Push;

interface PushDelivery
{
    /**
     * @param  array{endpoint:string,keys:array{p256dh:string,auth:string}}  $subscription
     * @param  array{subject:string,publicKey:string,privateKey:string}  $credentials
     * @return 'accepted'|'expired'|'unavailable'
     */
    public function send(array $subscription, array $credentials, bool $test = false): string;
}
