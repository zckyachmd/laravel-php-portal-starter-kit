<?php

namespace App\Inbox\Push;

use GuzzleHttp\Client;
use GuzzleHttp\Handler\CurlHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Psr7\HttpFactory;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;
use Psr\Log\NullLogger;
use Throwable;

final class BrowserPushDelivery implements PushDelivery
{
    public function send(array $subscription, array $credentials, bool $test = false): string
    {
        try {
            $host = PushEndpoint::host($subscription['endpoint']);
            if ($host === null) {
                return 'unavailable';
            }
            // Pin a positively resolved, globally routable IPv4 address to the
            // original TLS hostname, and prohibit redirects and configured proxies.
            $addresses = gethostbynamel($host);
            if (! is_array($addresses) || $addresses === [] || array_filter($addresses, fn ($address) => ! PushEndpoint::publicIpv4($address)) !== []) {
                return 'unavailable';
            }
            $client = new Client([
                'handler' => HandlerStack::create(new CurlHandler),
                'connect_timeout' => 3,
                'timeout' => 5,
                'allow_redirects' => false,
                'verify' => true,
                'proxy' => '',
                'curl' => [CURLOPT_RESOLVE => [$host.':443:'.$addresses[0]], CURLOPT_PROXY => ''],
            ]);
            $factory = new HttpFactory;
            $push = new WebPush(['VAPID' => $credentials], ['TTL' => $test ? 60 : 0, 'urgency' => 'normal', 'topic' => $test ? 'portal-test' : 'portal-notices'], $client, $factory, $factory, logger: new NullLogger);
            $report = $push->sendOneNotification(Subscription::create([...$subscription, 'contentEncoding' => 'aes128gcm']), $test ? '{"version":1,"kind":"test"}' : '{"version":1}');
            if ($report->isSubscriptionExpired()) {
                return 'expired';
            }

            return $report->isSuccess() ? 'accepted' : 'unavailable';
        } catch (Throwable) {
            // The endpoint, auth key, HTTP headers, remote response and VAPID
            // credentials must never be attached to logs or failed queue payloads.
            return 'unavailable';
        }
    }
}
