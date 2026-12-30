<?php

namespace App\Inbox\Push;

use GuzzleHttp\Client;
use GuzzleHttp\Handler\CurlHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Psr7\HttpFactory;
use Minishlink\WebPush\MessageSentReport;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;
use Psr\Log\NullLogger;
use Throwable;

final class BrowserPushDelivery implements PushDelivery
{
    public function send(array $subscription, array $credentials, bool $test = false): string
    {
        $stage = 'unavailable';
        try {
            $host = PushEndpoint::host($subscription['endpoint']);
            if ($host === null) {
                return 'registration_unavailable';
            }
            // Pin a positively resolved, globally routable IPv4 address to the
            // original TLS hostname, and prohibit redirects and configured proxies.
            $addresses = gethostbynamel($host);
            if (! is_array($addresses) || $addresses === [] || array_filter($addresses, fn ($address) => ! PushEndpoint::publicIpv4($address)) !== []) {
                return 'dns_unavailable';
            }
            $stage = 'configuration_unavailable';
            $client = self::client($host, $addresses[0]);
            $factory = new HttpFactory;
            $push = new WebPush(['VAPID' => $credentials], ['TTL' => $test ? 60 : 0, 'urgency' => 'normal', 'topic' => $test ? 'portal-test' : 'portal-notices'], $client, $factory, $factory, logger: new NullLogger);
            $stage = 'preparation_unavailable';
            $report = $push->sendOneNotification(Subscription::create([...$subscription, 'contentEncoding' => 'aes128gcm']), $test ? '{"version":1,"kind":"test"}' : '{"version":1}');

            return self::classifyReport($report);
        } catch (Throwable) {
            // The endpoint, auth key, HTTP headers, remote response and VAPID
            // credentials must never be attached to logs or failed queue payloads.
            return $stage;
        }
    }

    private static function client(string $host, string $address): Client
    {
        return new Client([
            'handler' => HandlerStack::create(new CurlHandler),
            'connect_timeout' => 3,
            'timeout' => 5,
            'allow_redirects' => false,
            'verify' => true,
            'proxy' => '',
            'curl' => [CURLOPT_RESOLVE => [$host.':443:'.$address]],
        ]);
    }

    /**
     * Only report a fixed stage/status class. Never expose response text or the request.
     *
     * @return 'accepted'|'expired'|'network_unavailable'|'provider_bad_request'|'provider_auth_error'|'provider_rate_limited'|'provider_client_error'|'provider_server_error'|'provider_other_response'
     */
    public static function classifyReport(MessageSentReport $report): string
    {
        if ($report->isSubscriptionExpired()) {
            return 'expired';
        }
        $response = $report->getResponse();
        if ($response === null) {
            return 'network_unavailable';
        }
        $code = $response->getStatusCode();
        if ($report->isSuccess() && $code >= 200 && $code < 300) {
            return 'accepted';
        }

        return match (true) {
            $code === 400 => 'provider_bad_request',
            in_array($code, [401, 403], true) => 'provider_auth_error',
            $code === 429 => 'provider_rate_limited',
            $code >= 400 && $code < 500 => 'provider_client_error',
            $code >= 500 && $code < 600 => 'provider_server_error',
            default => 'provider_other_response',
        };
    }
}
