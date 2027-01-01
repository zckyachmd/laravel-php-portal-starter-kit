<?php

namespace App\Providers;

use App\Actions\Fortify\CreateNewUser;
use App\Actions\Fortify\ResetUserPassword;
use App\Http\Responses\InvalidPasswordResetResponse;
use App\Http\Responses\PortalPasswordResetResponse;
use App\Http\Responses\VerifiedEmailResponse;
use App\Models\User;
use App\Services\Auth\LoginIdentifier;
use App\Services\Auth\PortalLoginRateLimiter;
use App\Services\Auth\VerificationLink;
use App\Services\Mail\MailDeliveryTransport;
use App\Services\Mail\PortalMail;
use App\Services\Mail\TrackedMailChannel;
use App\Services\Notifications\PushSubscriptions;
use App\Services\Realtime\Reverb\OriginRestrictedServer;
use App\Services\Realtime\Reverb\PrivateChannelEventHandler;
use App\Services\Settings\PasswordPolicy;
use App\Support\Installation\ProductProfile;
use App\Support\PortalUrl;
use Illuminate\Auth\Events\Logout;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Notifications\Channels\MailChannel;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\Contracts\FailedPasswordResetResponse;
use Laravel\Fortify\Contracts\PasswordResetResponse;
use Laravel\Fortify\Contracts\VerifyEmailResponse;
use Laravel\Fortify\Fortify;
use Laravel\Fortify\LoginRateLimiter;
use Laravel\Passkeys\Passkeys;
use Laravel\Reverb\Protocols\Pusher\EventHandler;
use Laravel\Reverb\Protocols\Pusher\Server;
use Spatie\Permission\Models\Role;
use Throwable;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(MailDeliveryTransport::class);
        $this->app->bind(MailChannel::class, TrackedMailChannel::class);
        $this->app->bind(Server::class, OriginRestrictedServer::class);
        $this->app->bind(EventHandler::class, PrivateChannelEventHandler::class);
        // Only approved versioned routes are registered for this slice.
        Fortify::ignoreRoutes();
        Passkeys::ignoreRoutes();
        $this->app->singleton(LoginRateLimiter::class, PortalLoginRateLimiter::class);
        $this->app->singleton(VerifyEmailResponse::class, VerifiedEmailResponse::class);
        $this->app->singleton(PasswordResetResponse::class, PortalPasswordResetResponse::class);
        $this->app->singleton(FailedPasswordResetResponse::class, InvalidPasswordResetResponse::class);
    }

    public function boot(): void
    {
        // An unconfigured checkout supports only offline configuration and liveness.
        // Runtime registration (including the database cache-backed rate limiter) waits for identity.
        if ($this->app->runningConsoleCommand('product:configure') || ! is_array(config('product')) || config('product.product_id') === ProductProfile::TEMPLATE_PRODUCT_ID) {
            return;
        }

        // Run before Spatie detaches grants and memberships in its deleting listener.
        Event::listen('eloquent.deleting: '.Role::class, function ($role): void {
            if (DB::table('roles')->useWritePdo()->where('id', $role->getKey())->whereNotNull('name_key')->exists()) {
                throw new \RuntimeException('Defined role is protected.');
            }
        });
        Event::listen(MessageSending::class, fn (MessageSending $event) => app(MailDeliveryTransport::class)->beforeSend($event));
        Event::listen(MessageSent::class, fn (MessageSent $event) => app(MailDeliveryTransport::class)->afterSend($event));

        // On explicit logout the exact browser subscription is removed before
        // Fortify invalidates its session. Cleanup failure cannot block logout;
        // delivery also requires that same current database session.
        Event::listen(Logout::class, function (Logout $event): void {
            try {
                $request = app(Request::class);
                if ($event->guard === 'web' && $event->user instanceof User && $request->hasSession()) {
                    app(PushSubscriptions::class)->unregister($event->user, $request->session()->getId());
                }
            } catch (Throwable) {
                // Optional push cleanup is not an authentication dependency.
            }
        });

        // One runtime credential policy for all password creation paths.
        Password::defaults(fn (): Password => app(PasswordPolicy::class)->rule());

        Fortify::authenticateUsing(function (Request $request): ?User {
            $identifier = LoginIdentifier::fromRequest($request);
            $provider = Auth::createUserProvider('users');
            if ($identifier === null || $provider === null) {
                return null;
            }
            $credentials = ['password' => $request->input('password')];
            $user = $provider->retrieveByCredentials([...$credentials, LoginIdentifier::column($identifier) => $identifier]);
            if (! $user instanceof User || ! $provider->validateCredentials($user, $credentials) || ! $user->isActive()) {
                return null;
            }
            if (config('hashing.rehash_on_login', true)) {
                $provider->rehashPasswordIfRequired($user, $credentials);
            }

            return $user;
        });
        Fortify::confirmPasswordsUsing(fn (User $user, ?string $password): bool => is_string($password)
            && Auth::guard('web')->validate(['id' => $user->getKey(), 'password' => $password]));
        config([
            'fortify.home' => PortalUrl::path('/login'),
            'fortify.redirects.email-verification' => PortalUrl::path('/verify-email'),
        ]);

        Fortify::createUsersUsing(CreateNewUser::class);
        Fortify::resetUserPasswordsUsing(ResetUserPassword::class);
        $passwordResetUrl = function (User $user, string $token): string {
            return app(VerificationLink::class)->publicOrigin().PortalUrl::path('/reset-password').'?'.http_build_query([
                'token' => $token,
                'email' => $user->getEmailForPasswordReset(),
            ], '', '&', PHP_QUERY_RFC3986);
        };
        ResetPassword::createUrlUsing($passwordResetUrl);
        VerifyEmail::createUrlUsing(fn (User $user): string => app(VerificationLink::class)->forUser($user));
        ResetPassword::toMailUsing(fn (User $user, string $token): MailMessage => app(PortalMail::class)->reset($user, $passwordResetUrl($user, $token)));
        VerifyEmail::toMailUsing(fn (User $user, string $url): MailMessage => app(PortalMail::class)->verify($user, $url));

        RateLimiter::for('portal-login', function (Request $request): array {
            $identifier = LoginIdentifier::fromRequest($request);
            $userId = $identifier === null ? null : User::query()->where(LoginIdentifier::column($identifier), $identifier)->value('id');
            $principal = $userId === null ? 'unknown:'.hash('sha256', $identifier ?? '') : 'user:'.$userId;

            return [Limit::perMinute(5)->by($principal.'|'.$request->ip()), Limit::perMinute(30)->by('login-ip|'.$request->ip())];
        });
        RateLimiter::for('portal-recovery', function (Request $request): array {
            $email = $request->input('email');

            return [Limit::perMinute(5)->by(hash('sha256', is_string($email) ? Str::lower($email) : 'invalid').'|'.$request->ip()), Limit::perMinute(20)->by('recovery-ip|'.$request->ip())];
        });
        RateLimiter::for('portal-email-change', fn (Request $request) => Limit::perMinute(6)
            ->by(($request->route()?->uri() ?? $request->path()).'|'.($request->user()?->getAuthIdentifier() ?? $request->ip())));
        RateLimiter::for('portal-enrollment-cancel', fn (Request $request) => Limit::perMinute(6)
            ->by((string) ($request->user()?->getAuthIdentifier() ?? $request->ip())));
        RateLimiter::for('portal-passkeys', fn (Request $request) => Limit::perMinute(6)
            ->by(($request->route()?->uri() ?? $request->path()).'|'.$request->ip()));
        RateLimiter::for('portal-challenge', fn (Request $request) => Limit::perMinute(5)
            ->by((string) $request->session()->get('login.id', $request->ip()).'|'.$request->ip()));
    }
}
