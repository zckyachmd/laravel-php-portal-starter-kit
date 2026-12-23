<?php

use App\Http\Controllers\Api\V1\AccountSecurityController;
use App\Http\Controllers\Api\V1\AuthSessionController;
use App\Http\Controllers\Api\V1\PasskeyController;
use App\Http\Controllers\Api\V1\PasswordRecoveryController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePasskeyCeremony;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;
use Laravel\Fortify\Http\Controllers\ConfirmablePasswordController;
use Laravel\Fortify\Http\Controllers\ConfirmedTwoFactorAuthenticationController;
use Laravel\Fortify\Http\Controllers\EmailVerificationNotificationController;
use Laravel\Fortify\Http\Controllers\NewPasswordController;
use Laravel\Fortify\Http\Controllers\RecoveryCodeController;
use Laravel\Fortify\Http\Controllers\RegisteredUserController;
use Laravel\Fortify\Http\Controllers\TwoFactorAuthenticatedSessionController;
use Laravel\Fortify\Http\Controllers\TwoFactorAuthenticationController;
use Laravel\Fortify\Http\Controllers\TwoFactorQrCodeController;
use Laravel\Fortify\Http\Controllers\TwoFactorSecretKeyController;
use Laravel\Fortify\Http\Controllers\VerifyEmailController;

// These versioned JSON endpoints intentionally use the browser session + CSRF
// middleware rather than creating API tokens. The health route stays stateless.
Route::get('/auth/session', [AuthSessionController::class, 'session'])->middleware(PortalAuthBoundary::class)->name('api.v1.auth.session');
Route::get('/access', [AuthSessionController::class, 'access'])->middleware([PortalAuthBoundary::class, 'auth:sanctum'])->name('api.v1.access');
Route::prefix('auth')->group(function (): void {
    Route::middleware([PortalAuthBoundary::class, 'throttle:portal-passkeys', RequirePasskeyCeremony::class.':login'])->group(function (): void {
        Route::get('/passkeys/login/options', [PasskeyController::class, 'loginOptions'])->block(10, 10);
        Route::post('/passkeys/login', [PasskeyController::class, 'login'])->block(10, 10);
    });
    Route::middleware([PortalAuthBoundary::class, 'auth:web', 'throttle:portal-passkeys', RequirePasskeyCeremony::class.':confirm'])->group(function (): void {
        Route::get('/passkeys/confirm/options', [PasskeyController::class, 'confirmOptions'])->block(10, 10);
        Route::post('/passkeys/confirm', [PasskeyController::class, 'confirm'])->block(10, 10);
    });
    Route::middleware([PortalAuthBoundary::class, 'auth:web', 'throttle:portal-passkeys', 'password.confirm', RequirePasskeyCeremony::class.':registration'])->group(function (): void {
        Route::get('/user/passkeys/options', [PasskeyController::class, 'registrationOptions'])->block(10, 10);
        Route::post('/user/passkeys', [PasskeyController::class, 'register'])->block(10, 10);
    });
    Route::get('/options', [AuthSessionController::class, 'options'])->middleware(PortalAuthBoundary::class)->name('api.v1.auth.options');
    Route::post('/register', [RegisteredUserController::class, 'store'])->middleware(['throttle:portal-recovery', PortalAuthBoundary::class.':register'])->name('register.store')->block(10, 10);
    Route::post('/forgot-password', [PasswordRecoveryController::class, 'requestLink'])->middleware(['throttle:portal-recovery', PortalAuthBoundary::class.':forgot'])->name('password.email');
    Route::post('/reset-password', [NewPasswordController::class, 'store'])->middleware(['throttle:portal-recovery', PortalAuthBoundary::class.':reset'])->name('password.update')->block(10, 10);
    Route::post('/login', [AuthenticatedSessionController::class, 'store'])->middleware([PortalAuthBoundary::class.':login', 'throttle:portal-login'])->name('login.store')->block(10, 10);
    Route::post('/two-factor-challenge', [TwoFactorAuthenticatedSessionController::class, 'store'])->middleware(['throttle:portal-challenge', PortalAuthBoundary::class.':challenge'])->block(10, 10);
    Route::post('/cancel-challenge', [AuthSessionController::class, 'cancelChallenge'])->middleware(PortalAuthBoundary::class)->name('api.v1.auth.cancel-challenge')->block(10, 10);
    Route::middleware([PortalAuthBoundary::class, 'auth:web'])->group(function (): void {
        Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->name('logout')->block(10, 10);
        Route::post('/email/verification-notification', [EmailVerificationNotificationController::class, 'store'])->middleware('throttle:6,1')->name('verification.send');
        Route::post('/user/confirm-password', [ConfirmablePasswordController::class, 'store'])->middleware([PortalAuthBoundary::class.':password', 'throttle:6,1']);
        Route::middleware('password.confirm')->group(function (): void {
            Route::delete('/user/two-factor-authentication', [AccountSecurityController::class, 'disableTotp'])->middleware([RequirePortalAccess::class, 'throttle:6,1'])->block(10, 10);
            Route::post('/user/two-factor-recovery-codes', [AccountSecurityController::class, 'regenerateRecoveryCodes'])->middleware([RequirePortalAccess::class, 'throttle:6,1'])->block(10, 10);
            Route::post('/user/two-factor-authentication', [TwoFactorAuthenticationController::class, 'store'])->middleware(PortalAuthBoundary::class.':enable');
            Route::get('/user/two-factor-qr-code', [TwoFactorQrCodeController::class, 'show'])->middleware(PortalAuthBoundary::class.':secret');
            Route::get('/user/two-factor-secret-key', [TwoFactorSecretKeyController::class, 'show'])->middleware(PortalAuthBoundary::class.':secret');
            Route::post('/user/confirmed-two-factor-authentication', [ConfirmedTwoFactorAuthenticationController::class, 'store'])->middleware(['throttle:6,1', PortalAuthBoundary::class.':confirm'])->block(10, 10);
            Route::get('/user/two-factor-recovery-codes', [RecoveryCodeController::class, 'index'])->middleware(PortalAuthBoundary::class.':recovery');
            Route::post('/user/two-factor-recovery-codes/acknowledge', [AuthSessionController::class, 'acknowledgeRecovery'])->middleware(PortalAuthBoundary::class.':acknowledge');
        });
    });
    Route::get('/email/verify/{id}/{hash}', VerifyEmailController::class)->middleware([PortalAuthBoundary::class.':verify', 'auth:web', 'signed:relative', 'throttle:6,1'])->name('verification.verify');
});
