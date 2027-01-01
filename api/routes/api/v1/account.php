<?php

use App\Http\Controllers\Api\V1\AccountController;
use App\Http\Controllers\Api\V1\AccountEmailController;
use App\Http\Controllers\Api\V1\AccountNotificationController;
use App\Http\Controllers\Api\V1\AccountNotificationPreferenceController;
use App\Http\Controllers\Api\V1\AccountPreferenceController;
use App\Http\Controllers\Api\V1\AccountPushController;
use App\Http\Controllers\Api\V1\AccountSecurityController;
use App\Http\Controllers\Api\V1\AccountSessionController;
use App\Http\Controllers\Api\V1\ChatAlertController;
use App\Http\Controllers\Api\V1\PasskeyController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequireAccountAccess;
use Illuminate\Support\Facades\Route;

// All listed account operations scope the current security-complete account, not the App Console.
Route::prefix('account')->name('api.v1.account.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequireAccountAccess::class])->group(function (): void {
    Route::get('/passkeys', [PasskeyController::class, 'index'])->name('passkeys.index');
    Route::get('/preferences', [AccountPreferenceController::class, 'show'])->name('preferences.show');
    Route::get('/security', [AccountController::class, 'security'])->name('security.show');
    Route::post('/passkeys/use-alternative', [PasskeyController::class, 'useAlternativeSignIn'])->middleware(['password.confirm', 'throttle:portal-passkeys'])->block(10, 10)->name('passkeys.use-alternative');
    Route::delete('/passkeys/{id}', [PasskeyController::class, 'destroy'])->middleware(['password.confirm', 'throttle:portal-passkeys'])->whereNumber('id')->block(10, 10)->name('passkeys.destroy');
    Route::get('/web-push', [AccountPushController::class, 'show'])->name('web-push.show');
    Route::post('/web-push', [AccountPushController::class, 'store'])->middleware('throttle:6,1,account-web-push')->block(10, 10)->name('web-push.store');
    Route::delete('/web-push', [AccountPushController::class, 'destroy'])->middleware('throttle:6,1,account-web-push')->block(10, 10)->name('web-push.destroy');
    Route::post('/web-push/test', [AccountPushController::class, 'test'])->middleware('throttle:3,1,account-web-push-test')->block(10, 10)->name('web-push.test');
    Route::get('/web-push/test/{id}', [AccountPushController::class, 'testResult'])->whereUuid('id')->middleware('throttle:30,1,account-web-push-test-result')->name('web-push.test-result');
    Route::get('/notification-preferences', [AccountNotificationPreferenceController::class, 'show'])->name('notification-preferences.show');
    Route::patch('/notification-preferences', [AccountNotificationPreferenceController::class, 'update'])->middleware('throttle:20,1,account-notification-preferences')->block(10, 10)->name('notification-preferences.update');
    Route::get('/chat-alerts', ChatAlertController::class)->middleware('throttle:30,1,chat-alert-summary')->name('chat-alerts');
    Route::get('/notifications/foreground', [AccountNotificationController::class, 'foreground'])->middleware('throttle:30,1,account-foreground-notices')->name('notifications.foreground');
    Route::post('/notifications/{id}/foreground', [AccountNotificationController::class, 'claimForeground'])->whereUuid('id')->middleware('throttle:60,1,account-foreground-claims')->name('notifications.foreground.claim');
    Route::get('/notifications', [AccountNotificationController::class, 'index'])->name('notifications.index');
    Route::post('/notifications/read-all', [AccountNotificationController::class, 'markAllRead'])->middleware('throttle:30,1,account-notices')->name('notifications.read-all');
    Route::get('/notifications/{id}/download', [AccountNotificationController::class, 'download'])->whereUuid('id')->middleware('throttle:12,1,account-notice-download')->name('notifications.download');
    Route::post('/notifications/{id}/read', [AccountNotificationController::class, 'markRead'])->whereUuid('id')->middleware('throttle:30,1,account-notices')->name('notifications.read');
    Route::get('/profile', [AccountController::class, 'profile'])->name('profile.show');
    Route::get('/profile/avatar', [AccountController::class, 'avatarImage'])->name('profile.avatar');
    Route::get('/profile/cover', [AccountController::class, 'coverImage'])->name('profile.cover');
    Route::patch('/profile', [AccountController::class, 'updateProfile'])->middleware('throttle:portal-email-change')->block(10, 10)->name('profile.update');
    Route::post('/email/resend', [AccountEmailController::class, 'resend'])->middleware(['password.confirm', 'throttle:portal-email-change'])->block(10, 10)->name('email.resend');
    Route::delete('/email/pending', [AccountEmailController::class, 'cancel'])->middleware(['password.confirm', 'throttle:portal-email-change'])->block(10, 10)->name('email.cancel');
    Route::patch('/preferences', [AccountPreferenceController::class, 'update'])->name('preferences.update');
    Route::patch('/password', [AccountSecurityController::class, 'changePassword'])->middleware('throttle:6,1')->block(10, 10)->name('password.update');
    Route::post('/recovery-codes/view', [AccountSecurityController::class, 'viewRecoveryCodes'])->middleware('throttle:3,1,recovery-code-view')->block(10, 10)->name('recovery-codes.view');
    Route::get('/sessions', [AccountSessionController::class, 'index'])->name('sessions.index');
    Route::post('/sessions/revoke-others', [AccountSessionController::class, 'revokeOthers'])->middleware('throttle:6,1,account-sessions-revoke-others')->block(10, 10)->name('sessions.revoke-others');
    Route::delete('/sessions/{id}', [AccountSessionController::class, 'destroy'])->middleware('password.confirm')->name('sessions.destroy');
});

Route::get('/account/email/verify/{id}/{hash}', [AccountEmailController::class, 'verify'])
    ->middleware([PortalAuthBoundary::class.':verify', 'auth:web', RequireAccountAccess::class, 'signed:relative', 'throttle:portal-email-change'])
    ->block(10, 10)->name('api.v1.account.email.verify');
