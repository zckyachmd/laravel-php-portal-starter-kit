<?php

namespace App\Inbox\Push;

use App\Access\AccessMutationLock;
use App\Auth\AuthenticationSettings;
use App\Auth\DatabaseSessions;
use App\Auth\PasskeyAvailability;
use App\Auth\PasswordLifecycle;
use App\Auth\PortalSession;
use App\Inbox\AccountInbox;
use App\Inbox\AccountNoticeType;
use App\Jobs\SendAccountPushTest;
use App\Models\User;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use stdClass;
use Throwable;

final class PushSubscriptions
{
    private const MAX_DEVICES = 5;

    private const TEST_FAILURE_REASONS = [
        'registration_unavailable', 'dns_unavailable', 'network_unavailable',
        'provider_bad_request', 'provider_auth_error', 'provider_rate_limited',
        'provider_client_error', 'provider_server_error', 'provider_other_response',
        'configuration_unavailable', 'preparation_unavailable', 'unavailable',
    ];

    public function __construct(private readonly PushConfiguration $configuration, private readonly PortalSession $portal, private readonly DatabaseSessions $sessions) {}

    private function binding(User $user, string $session): string
    {
        return hash_hmac('sha256', 'web-push|'.$user->getKey().'|'.$session, (string) config('app.key'));
    }

    private function securityProof(User $user): string
    {
        // This is a one-way binding of the current credential/factor state,
        // never a copy of the authenticator secret or a reusable proof.
        return hash_hmac('sha256', json_encode([
            $this->portal->credentialFingerprint($user), (string) $user->two_factor_secret,
            (string) $user->two_factor_confirmed_at, $user->passkey_factor_required === true,
            $this->portal->requiresEnrolledPasskey($user),
        ], JSON_THROW_ON_ERROR), (string) config('app.key'));
    }

    /** @return array{account_id:string,available:bool,public_key:?string,subscribed:bool} */
    public function status(User $user, string $session): array
    {
        $credentials = $this->configuration->credentials();
        $row = $credentials ? DB::table('portal_push_subscriptions')->useWritePdo()->where('session_binding', $this->binding($user, $session))->where('user_id', $user->getKey())->first() : null;

        return ['account_id' => (string) $user->getKey(), 'available' => $credentials !== null, 'public_key' => $credentials['publicKey'] ?? null, 'subscribed' => $row !== null && $this->eligible($row, $user, $credentials['publicKey'])];
    }

    /** @param array{endpoint:string,keys:array{p256dh:string,auth:string}} $subscription */
    public function register(User $user, Request $request, array $subscription): void
    {
        $credentials = $this->configuration->credentials();
        abort_unless($credentials !== null, 503, 'Browser notifications are unavailable.');
        $session = $request->session()->getId();
        DB::transaction(function () use ($user, $request, $session, $subscription, $credentials): void {
            AccessMutationLock::acquire();
            $locked = User::query()->useWritePdo()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            abort_unless(in_array($this->portal->stateForUser($request, $locked), ['authenticated', 'team_workspace'], true) && (int) $locked->access_revision === (int) $user->access_revision, 409);
            $passkeyProof = $request->session()->get('portal.passkey_proof');
            $table = DB::table('portal_push_subscriptions');
            foreach ($table->useWritePdo()->where('user_id', $locked->getKey())->lockForUpdate()->get() as $row) {
                if (! $this->eligible($row, $locked, $credentials['publicKey'])) {
                    DB::table('portal_push_subscriptions')->where('id', $row->id)->delete();
                }
            }
            $binding = $this->binding($locked, $session);
            $endpointHash = hash('sha256', $subscription['endpoint']);
            $existing = DB::table('portal_push_subscriptions')->useWritePdo()->where('endpoint_hash', $endpointHash)->lockForUpdate()->first();
            // Never transfer a browser endpoint between accounts or sessions.
            abort_unless($existing === null || (string) $existing->user_id === (string) $locked->getKey() && hash_equals($existing->session_binding, $binding), 409, 'Renew the browser subscription and try again.');
            $current = DB::table('portal_push_subscriptions')->useWritePdo()->where('session_binding', $binding)->lockForUpdate()->first();
            abort_unless($current !== null || DB::table('portal_push_subscriptions')->where('user_id', $locked->getKey())->count() < self::MAX_DEVICES, 409, 'Device subscription limit reached.');
            DB::table('portal_push_subscriptions')->updateOrInsert(['session_binding' => $binding], [
                'id' => (string) Str::uuid7(), 'user_id' => $locked->getKey(), 'endpoint_hash' => $endpointHash,
                'encrypted_subscription' => Crypt::encryptString(json_encode([...$subscription, 'session' => $session, 'passkey' => is_string($passkeyProof) ? $passkeyProof : null], JSON_THROW_ON_ERROR)),
                'credential_proof' => $this->securityProof($locked), 'access_revision' => (int) $locked->access_revision,
                'authentication_version' => app(AuthenticationSettings::class)->current()['version'], 'vapid_key_hash' => hash('sha256', $credentials['publicKey']),
                'expires_at' => now()->addDays(30), 'created_at' => $current->created_at ?? now(), 'updated_at' => now(),
            ]);
        });
    }

    public function unregister(User $user, string $session): void
    {
        if (Schema::hasTable('portal_push_subscriptions')) {
            DB::table('portal_push_subscriptions')->where('user_id', $user->getKey())->where('session_binding', $this->binding($user, $session))->delete();
        }
    }

    /** Recheck authority immediately before each delivery; never read session payload. */
    private function eligible(stdClass $row, User $user, string $publicKey): bool
    {
        try {
            if (! $user->isActive() || ! $user->hasVerifiedEmail() || app(PasswordLifecycle::class)->reason($user) !== null
                || (string) $row->user_id !== (string) $user->getKey() || ! hash_equals($row->credential_proof, $this->securityProof($user))
                || (int) $row->access_revision !== (int) $user->access_revision || (int) $row->authentication_version !== app(AuthenticationSettings::class)->current()['version']
                || ! hash_equals($row->vapid_key_hash, hash('sha256', $publicKey)) || now()->greaterThanOrEqualTo(Carbon::parse($row->expires_at))
                || (! in_array(PortalSession::ENTRY_PERMISSION, $this->portal->grantedCapabilities($user), true) && ! app(TeamWorkspaceAccess::class)->hasEligibleWorkspace($user))) {
                return false;
            }
            $value = json_decode(Crypt::decryptString($row->encrypted_subscription), true, flags: JSON_THROW_ON_ERROR);
            if (! is_array($value) || ! is_string($value['session'] ?? null) || ! hash_equals($row->session_binding, $this->binding($user, $value['session']))) {
                return false;
            }

            if (! array_key_exists('passkey', $value) || ($value['passkey'] !== null && (! is_string($value['passkey']) || ! app(PasskeyAvailability::class)->enabled() || ! $user->passkeys()->whereKey($value['passkey'])->exists()))) {
                return false;
            }

            return $this->sessions->activeFor($user)->useWritePdo()->where('id', $value['session'])->exists();
        } catch (Throwable) {
            return false;
        }
    }

    /** Missing device consent never creates a deliverable export source. */
    public function hasEligibleDevice(User $user): bool
    {
        $credentials = $this->configuration->credentials();
        if ($credentials === null) {
            return false;
        }
        try {
            $rows = DB::table('portal_push_subscriptions')->useWritePdo()->where('user_id', $user->getKey())
                ->orderBy('id')->limit(self::MAX_DEVICES)->get();
            foreach ($rows as $row) {
                if ($this->eligible($row, $user, $credentials['publicKey'])) {
                    return true;
                }
            }
        } catch (Throwable) {
            // Optional browser delivery never prevents a durable in-app notice.
        }

        return false;
    }

    private function testResultKey(string $noticeId): string
    {
        return 'portal:push-test-result:'.$noticeId;
    }

    /** @return array{id:string,status:string,reason?:string} */
    public function testResult(User $user, string $session, string $noticeId): array
    {
        $result = Cache::store('database')->get($this->testResultKey($noticeId));
        $binding = $this->binding($user, $session);
        abort_unless(is_array($result) && is_string($result['binding'] ?? null)
            && hash_equals($binding, $result['binding'])
            && is_string($result['proof'] ?? null) && hash_equals($this->securityProof($user), $result['proof'])
            && ($result['access_revision'] ?? null) === (int) $user->access_revision
            && ($result['authentication_version'] ?? null) === app(AuthenticationSettings::class)->current()['version']
            && in_array($result['status'] ?? null, ['queued', 'provider_accepted', 'unavailable', 'expired'], true)
            && DB::table('account_notices')->useWritePdo()->where('id', $noticeId)->where('user_id', $user->getKey())
                ->where('type', AccountNoticeType::PushTest->value)->exists(), 404);
        $registration = DB::table('portal_push_subscriptions')->useWritePdo()->where('user_id', $user->getKey())
            ->where('session_binding', $binding)->first(['id']);
        abort_if($registration !== null && (string) $registration->id !== ($result['registration_id'] ?? null), 404);

        $status = $registration === null && $result['status'] !== 'expired' ? 'unavailable' : $result['status'];
        $reason = in_array($result['reason'] ?? null, self::TEST_FAILURE_REASONS, true)
            ? $result['reason']
            : ($registration === null ? 'registration_unavailable' : 'unavailable');

        return ['id' => $noticeId, 'status' => $status, ...($status === 'unavailable' ? ['reason' => $reason] : [])];
    }

    private function completeTest(string $noticeId, string $registrationId, string $status, ?string $reason = null): void
    {
        try {
            $cache = Cache::store('database');
            $key = $this->testResultKey($noticeId);
            $result = $cache->get($key);
            if (is_array($result) && ($result['registration_id'] ?? null) === $registrationId && ($result['status'] ?? null) === 'queued') {
                $cache->put($key, [...$result, 'status' => $status, ...($status === 'unavailable' ? ['reason' => in_array($reason, self::TEST_FAILURE_REASONS, true) ? $reason : 'unavailable'] : [])], 300);
            }
        } catch (Throwable) {
            // The status is best-effort. It never changes or retries transport.
        }
    }

    /** @return array{id:string,status:string} */
    public function queueTest(User $user, Request $request): array
    {
        $credentials = $this->configuration->credentials();
        // Keep the test inbox record and its database queue entry atomic.
        $queueConnection = config('queue.connections.database.connection');
        $cacheConnection = config('cache.stores.database.connection');
        abort_unless($credentials !== null && config('queue.connections.database.driver') === 'database'
            && ($queueConnection === null || $queueConnection === config('database.default'))
            && config('cache.stores.database.driver') === 'database'
            && ($cacheConnection === null || $cacheConnection === config('database.default')), 503, 'Notifications are unavailable.');
        $session = $request->session()->getId();

        return DB::transaction(function () use ($user, $request, $session, $credentials): array {
            AccessMutationLock::acquire();
            $locked = User::query()->useWritePdo()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            abort_unless(in_array($this->portal->stateForUser($request, $locked), ['authenticated', 'team_workspace'], true)
                && (int) $locked->access_revision === (int) $user->access_revision, 409);
            $row = DB::table('portal_push_subscriptions')->useWritePdo()->where('user_id', $locked->getKey())
                ->where('session_binding', $this->binding($locked, $session))->lockForUpdate()->first();
            abort_unless($row !== null && $this->eligible($row, $locked, $credentials['publicKey']), 409, 'Enable notifications first.');
            $recent = DB::table('account_notices')->useWritePdo()->where('user_id', $locked->getKey())
                ->where('type', AccountNoticeType::PushTest->value)->where('created_at', '>', now()->subMinute())->exists();
            abort_if($recent, 429, 'Wait before requesting another test.', ['Retry-After' => '60']);
            $notice = app(AccountInbox::class)->recordPushTest($locked);
            abort_unless(Cache::store('database')->put($this->testResultKey($notice), [
                'binding' => $row->session_binding,
                'registration_id' => (string) $row->id,
                'proof' => $this->securityProof($locked),
                'access_revision' => (int) $locked->access_revision,
                'authentication_version' => app(AuthenticationSettings::class)->current()['version'],
                'status' => 'queued',
            ], 300), 503, 'Notifications are unavailable.');
            Bus::dispatch(new SendAccountPushTest($notice, (string) $row->id));

            return ['id' => $notice, 'status' => 'queued'];
        });
    }

    public function deliverTest(string $noticeId, string $registrationId, PushDelivery $delivery): void
    {
        try {
            $result = Cache::store('database')->get($this->testResultKey($noticeId));
            if (! is_array($result) || ($result['registration_id'] ?? null) !== $registrationId
                || ($result['status'] ?? null) !== 'queued'
                || ! Cache::store('database')->add('portal:push-test:'.$noticeId, true, 600)) {
                return;
            }
            $credentials = $this->configuration->credentials();
            $notice = DB::table('account_notices')->useWritePdo()->where('id', $noticeId)
                ->where('type', AccountNoticeType::PushTest->value)->where('created_at', '>=', now()->subMinutes(5))->first(['id', 'user_id']);
            if (! $credentials || ! $notice) {
                $this->completeTest($noticeId, $registrationId, 'unavailable');

                return;
            }
            $row = DB::table('portal_push_subscriptions')->useWritePdo()->where('id', $registrationId)->where('user_id', $notice->user_id)->first();
            $user = User::query()->useWritePdo()->find($notice->user_id);
            if (! $row || ! $user || ! $this->eligible($row, $user, $credentials['publicKey'])) {
                $this->completeTest($noticeId, $registrationId, 'unavailable', 'registration_unavailable');

                return;
            }
            $value = json_decode(Crypt::decryptString($row->encrypted_subscription), true, flags: JSON_THROW_ON_ERROR);
            $outcome = $delivery->send(['endpoint' => $value['endpoint'], 'keys' => $value['keys']], $credentials, test: true);
            $this->completeTest($noticeId, $registrationId, match ($outcome) {
                'accepted' => 'provider_accepted',
                'expired' => 'expired',
                default => 'unavailable',
            }, $outcome);
            if ($outcome === 'expired') {
                DB::table('portal_push_subscriptions')->where('id', $row->id)->where('updated_at', $row->updated_at)->delete();
            }
        } catch (Throwable) {
            $this->completeTest($noticeId, $registrationId, 'unavailable');
            // Never expose transport details or retry an ambiguous test.
        }
    }

    private function registrationPredatesNotice(string $registrationId, string $noticeId): bool
    {
        // Both are assigned UUIDv7 at registration and notice creation. Compare
        // their millisecond timestamps, not random suffixes; ambiguous ties
        // fail closed so an opt-in cannot revive an earlier queued alert.
        return Str::isUuid($registrationId) && Str::isUuid($noticeId)
            && $registrationId[14] === '7' && $noticeId[14] === '7'
            && strcmp(substr($registrationId, 0, 13), substr($noticeId, 0, 13)) < 0;
    }

    public function deliverNotice(string $noticeId, PushDelivery $delivery): void
    {
        $receipt = app(NewsNoticeDelivery::class);
        $credentials = $this->configuration->credentials();
        if (! $credentials) {
            $receipt->suppress($noticeId);

            return;
        }
        $notice = DB::table('account_notices')->useWritePdo()->where('id', $noticeId)->whereIn('type', array_column(AccountNoticeType::cases(), 'value'))->where('type', '!=', AccountNoticeType::PushTest->value)->whereNull('read_at')->where('created_at', '>=', now()->subMinutes(5))->first(['id', 'user_id', 'type']);
        if (! $notice) {
            $receipt->suppress($noticeId);

            return;
        }
        $news = $notice->type === AccountNoticeType::NewsPublished->value;
        if ($news && ! $receipt->begin($noticeId)) {
            return;
        }
        $accepted = $uncertain = $attempted = false;
        try {
            $ids = DB::table('portal_push_subscriptions')->useWritePdo()->where('user_id', $notice->user_id)->orderBy('id')->limit(self::MAX_DEVICES)->pluck('id');
            foreach ($ids as $id) {
                $row = DB::table('portal_push_subscriptions')->useWritePdo()->where('id', $id)->first();
                $user = User::query()->useWritePdo()->find($notice->user_id);
                if (! $row || ! $user || ! $this->eligible($row, $user, $credentials['publicKey'])) {
                    if ($row) {
                        DB::table('portal_push_subscriptions')->where('id', $row->id)->where('updated_at', $row->updated_at)->delete();
                    }

                    continue;
                }
                try {
                    if (in_array($notice->type, [AccountNoticeType::ExportReady->value, AccountNoticeType::NewsPublished->value], true)) {
                        if (! $this->registrationPredatesNotice((string) $id, $noticeId)) {
                            continue;
                        }
                        $guard = $notice->type === AccountNoticeType::NewsPublished->value
                            ? app(NewsNoticeDelivery::class) : app(ExportNoticeDelivery::class);
                        $claimedEndpoint = (string) $row->endpoint_hash;
                        if (! $guard->claim($user, $noticeId, $claimedEndpoint)) {
                            continue;
                        }
                        // Re-read consent, export scope and exact registered device after claiming,
                        // without holding any transaction/lock across an external transport.
                        $row = DB::table('portal_push_subscriptions')->useWritePdo()->where('id', $id)->first();
                        $user = User::query()->useWritePdo()->find($notice->user_id);
                        $freshCredentials = $this->configuration->credentials();
                        if (! $row || ! hash_equals($claimedEndpoint, (string) $row->endpoint_hash) || ! $user || ! $freshCredentials || ! $this->eligible($row, $user, $freshCredentials['publicKey']) || ! $guard->allowed($user, $noticeId)) {
                            continue;
                        }
                        $credentials = $freshCredentials;
                    }
                    $value = json_decode(Crypt::decryptString($row->encrypted_subscription), true, flags: JSON_THROW_ON_ERROR);
                    $outcome = $delivery->send(['endpoint' => $value['endpoint'], 'keys' => $value['keys']], $credentials);
                    if ($news) {
                        $accepted = $accepted || $outcome === 'accepted';
                        $uncertain = $uncertain || in_array($outcome, ['dns_unavailable', 'network_unavailable', 'unavailable'], true);
                        $attempted = $attempted || ! in_array($outcome, ['configuration_unavailable', 'preparation_unavailable', 'registration_unavailable'], true);
                    }
                    if ($outcome === 'expired') {
                        DB::table('portal_push_subscriptions')->where('id', $row->id)->where('updated_at', $row->updated_at)->delete();
                    }
                } catch (Throwable) {
                    if ($news) {
                        $uncertain = true;
                    }
                    // The durable inbox remains the source of truth; no secret-bearing failure report.
                }
            }
        } catch (Throwable $error) {
            if (! $news) {
                throw $error;
            }
            $uncertain = true;
        } finally {
            if ($news) {
                $receipt->finish($noticeId, $accepted, $uncertain, $attempted);
            }
        }
    }

    public function pruneExpired(): void
    {
        if (Schema::hasTable('portal_push_subscriptions')) {
            DB::table('portal_push_subscriptions')->where('expires_at', '<=', now())->delete();
        }
    }
}
