<?php

namespace App\Services\Notifications\Push;

interface PushDelivery
{
    /**
     * @param  array{endpoint:string,keys:array{p256dh:string,auth:string}}  $subscription
     * @param  array{subject:string,publicKey:string,privateKey:string}  $credentials
     * @return 'accepted'|'expired'|'unavailable'|'registration_unavailable'|'dns_unavailable'|'network_unavailable'|'provider_bad_request'|'provider_auth_error'|'provider_rate_limited'|'provider_client_error'|'provider_server_error'|'provider_other_response'|'configuration_unavailable'|'preparation_unavailable'
     */
    public function send(array $subscription, array $credentials, NativeNoticeContent $content): string;
}
