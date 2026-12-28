<?php

namespace App\Providers;

use App\Actions\Fortify\CreateNewUser;
use App\Actions\Fortify\ResetUserPassword;
use App\Auth\PortalUrl;
use App\Auth\VerificationLink;
use App\Http\Responses\InvalidPasswordResetResponse;
use App\Http\Responses\PortalPasswordResetResponse;
use App\Http\Responses\VerifiedEmailResponse;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\Contracts\FailedPasswordResetResponse;
use Laravel\Fortify\Contracts\PasswordResetResponse;
use Laravel\Fortify\Contracts\VerifyEmailResponse;
use Laravel\Fortify\Fortify;
use Laravel\Passkeys\Passkeys;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Only approved versioned routes are registered for this slice.
        Fortify::ignoreRoutes();
        Passkeys::ignoreRoutes();
        $this->app->singleton(VerifyEmailResponse::class, VerifiedEmailResponse::class);
        $this->app->singleton(PasswordResetResponse::class, PortalPasswordResetResponse::class);
        $this->app->singleton(FailedPasswordResetResponse::class, InvalidPasswordResetResponse::class);
    }

    public function boot(): void
    {
        // Bcrypt limits input to 72 bytes, while Laravel max counts characters.
        Password::defaults(fn (): Password => Password::min(12)->rules(['regex:/\\A[^\\x00]{1,72}\\z/']));

        Fortify::authenticateUsing(function (Request $request): ?User {
            $identifier = self::loginIdentifier($request);
            $provider = Auth::createUserProvider('users');
            if ($identifier === null || $provider === null) {
                return null;
            }
            $credentials = ['password' => $request->input('password')];
            $user = $provider->retrieveByCredentials([...$credentials, self::loginColumn($identifier) => $identifier]);
            if (! $user instanceof User || ! $provider->validateCredentials($user, $credentials)) {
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
        ResetPassword::createUrlUsing(function (User $user, string $token): string {
            return app(VerificationLink::class)->publicOrigin().PortalUrl::path('/reset-password').'?'.http_build_query([
                'token' => $token,
                'email' => $user->getEmailForPasswordReset(),
            ], '', '&', PHP_QUERY_RFC3986);
        });
        VerifyEmail::createUrlUsing(fn (User $user): string => app(VerificationLink::class)->forUser($user));

        RateLimiter::for('portal-login', function (Request $request): array {
            $identifier = self::loginIdentifier($request);
            $userId = $identifier === null ? null : User::query()->where(self::loginColumn($identifier), $identifier)->value('id');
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

    private static function loginIdentifier(Request $request): ?string
    {
        $identifier = $request->input('identifier');

        return is_string($identifier) && strlen($identifier) <= 255 ? Str::lower(trim($identifier)) : null;
    }

    private static function loginColumn(string $identifier): string
    {
        return str_contains($identifier, '@') ? 'email' : 'username';
    }
}
