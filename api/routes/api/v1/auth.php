<?php

use App\Http\Controllers\Api\V1\AccountSecurityController;
use App\Http\Controllers\Api\V1\AuthSessionController;
use App\Http\Controllers\Api\V1\PasskeyController;
use App\Http\Controllers\Api\V1\PasswordRecoveryController;
use App\Http\Controllers\Api\V1\TotpEnrollmentController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequireAccountAccess;
use App\Http\Middleware\RequirePasskeyCeremony;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;
use Laravel\Fortify\Http\Controllers\ConfirmablePasswordController;
use Laravel\Fortify\Http\Controllers\EmailVerificationNotificationController;
use Laravel\Fortify\Http\Controllers\NewPasswordController;
use Laravel\Fortify\Http\Controllers\RegisteredUserController;
use Laravel\Fortify\Http\Controllers\TwoFactorAuthenticatedSessionController;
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
        Route::patch('/user/required-password', [AccountSecurityController::class, 'changeRequiredPassword'])->middleware('throttle:6,1,required-password')->block(10, 10);
        Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->name('logout')->block(10, 10);
        Route::post('/email/verification-notification', [EmailVerificationNotificationController::class, 'store'])->middleware('throttle:6,1')->name('verification.send');
        Route::post('/user/confirm-password', [ConfirmablePasswordController::class, 'store'])->middleware([PortalAuthBoundary::class.':password', 'throttle:6,1']);
        Route::delete('/user/two-factor-enrollment', [TotpEnrollmentController::class, 'cancel'])->middleware('throttle:portal-enrollment-cancel')->block(10, 10);
        Route::post('/user/two-factor-recovery-codes/finish', [AccountSecurityController::class, 'finishRecoveryCodeRotation'])->middleware([RequireAccountAccess::class, 'throttle:6,1,recovery-rotation'])->block(10, 10);
        Route::delete('/user/two-factor-recovery-codes/pending', [AccountSecurityController::class, 'cancelRecoveryCodeRotation'])->middleware([RequireAccountAccess::class, 'throttle:6,1,recovery-rotation'])->block(10, 10);
        Route::middleware('password.confirm')->group(function (): void {
            Route::delete('/user/two-factor-authentication', [AccountSecurityController::class, 'disableTotp'])->middleware([RequireAccountAccess::class, 'throttle:6,1'])->block(10, 10);
            Route::post('/user/two-factor-recovery-codes', [AccountSecurityController::class, 'regenerateRecoveryCodes'])->middleware([RequireAccountAccess::class, 'throttle:6,1,recovery-rotation'])->block(10, 10);
            Route::post('/user/two-factor-authentication', [TotpEnrollmentController::class, 'enable'])->block(10, 10);
            Route::get('/user/two-factor-qr-code', [TotpEnrollmentController::class, 'qr'])->block(10, 10);
            Route::get('/user/two-factor-secret-key', [TotpEnrollmentController::class, 'secret'])->block(10, 10);
            Route::post('/user/confirmed-two-factor-authentication', [TotpEnrollmentController::class, 'verify'])->middleware('throttle:6,1')->block(10, 10);
            Route::get('/user/two-factor-recovery-codes', [TotpEnrollmentController::class, 'recovery'])->block(10, 10);
            Route::post('/user/two-factor-recovery-codes/acknowledge', [TotpEnrollmentController::class, 'activate'])->block(10, 10);
        });
    });
    Route::get('/email/verify/{id}/{hash}', VerifyEmailController::class)->middleware([PortalAuthBoundary::class.':verify', 'auth:web', 'signed:relative', 'throttle:6,1'])->name('verification.verify');
});
