<?php

use App\Http\Controllers\Api\V1\AccountController;
use App\Http\Controllers\Api\V1\AccountEmailController;
use App\Http\Controllers\Api\V1\AccountSecurityController;
use App\Http\Controllers\Api\V1\AccountSessionController;
use App\Http\Controllers\Api\V1\PasskeyController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::prefix('account')->name('api.v1.account.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/passkeys', [PasskeyController::class, 'index'])->name('passkeys.index');
    Route::delete('/passkeys/{id}', [PasskeyController::class, 'destroy'])->middleware(['password.confirm', 'throttle:portal-passkeys'])->whereNumber('id')->block(10, 10)->name('passkeys.destroy');
    Route::get('/profile', [AccountController::class, 'profile'])->name('profile.show');
    Route::patch('/profile', [AccountController::class, 'updateProfile'])->middleware('throttle:portal-email-change')->block(10, 10)->name('profile.update');
    Route::post('/email/resend', [AccountEmailController::class, 'resend'])->middleware(['password.confirm', 'throttle:portal-email-change'])->block(10, 10)->name('email.resend');
    Route::delete('/email/pending', [AccountEmailController::class, 'cancel'])->middleware(['password.confirm', 'throttle:portal-email-change'])->block(10, 10)->name('email.cancel');
    Route::get('/preferences', [AccountController::class, 'preferences'])->name('preferences.show');
    Route::patch('/preferences', [AccountController::class, 'updatePreferences'])->name('preferences.update');
    Route::patch('/password', [AccountSecurityController::class, 'changePassword'])->middleware('throttle:6,1')->block(10, 10)->name('password.update');
    Route::get('/security', [AccountController::class, 'security'])->name('security.show');
    Route::get('/sessions', [AccountSessionController::class, 'index'])->name('sessions.index');
    Route::delete('/sessions/{id}', [AccountSessionController::class, 'destroy'])->middleware('password.confirm')->name('sessions.destroy');
});

Route::get('/account/email/verify/{id}/{hash}', [AccountEmailController::class, 'verify'])
    ->middleware([PortalAuthBoundary::class.':verify', 'auth:web', RequirePortalAccess::class, 'signed:relative', 'throttle:portal-email-change'])
    ->block(10, 10)->name('api.v1.account.email.verify');
