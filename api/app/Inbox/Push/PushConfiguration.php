<?php

namespace App\Inbox\Push;

use Illuminate\Support\Facades\Schema;

final class PushConfiguration
{
    /** @return array{subject:string,publicKey:string,privateKey:string}|null */
    public function credentials(): ?array
    {
        if (config('webpush.enabled') !== true || config('session.driver') !== 'database' || ! Schema::hasTable('portal_push_subscriptions')) {
            return null;
        }
        $subject = config('webpush.subject');
        $public = config('webpush.public_key');
        $private = config('webpush.private_key');
        if (! is_string($subject) || ! str_starts_with($subject, 'mailto:') || ! filter_var(substr($subject, 7), FILTER_VALIDATE_EMAIL)
            || ! is_string($public) || ! PushEndpoint::key($public, 65, true)
            || ! is_string($private) || ! PushEndpoint::key($private, 32)) {
            return null;
        }

        return ['subject' => $subject, 'publicKey' => $public, 'privateKey' => $private];
    }
}
