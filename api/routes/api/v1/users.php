<?php

use App\Http\Controllers\Api\V1\UserDirectoryExportController;
use App\Http\Controllers\Api\V1\UsersController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::prefix('users')->name('api.v1.users.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/', [UsersController::class, 'index'])->name('index');
    Route::post('/export', UserDirectoryExportController::class)->middleware('throttle:5,1,user-directory-export')->block(10, 10)->name('export');
    Route::get('/{user}', [UsersController::class, 'show'])->whereNumber('user')->name('show');
    Route::patch('/{user}/app-roles', [UsersController::class, 'updateAppRoles'])->whereNumber('user')->middleware('throttle:12,1,user-administration')->block(10, 10)->name('app-roles.update');
    Route::patch('/{user}/status', [UsersController::class, 'updateStatus'])->whereNumber('user')->middleware('throttle:12,1,user-administration')->block(10, 10)->name('status.update');
    Route::post('/{user}/reset-authenticator', [UsersController::class, 'resetAuthenticator'])->whereNumber('user')->middleware('throttle:3,1,user-security-recovery')->block(10, 10)->name('security.authenticator.reset');
    Route::post('/{user}/remove-passkeys', [UsersController::class, 'removePasskeys'])->whereNumber('user')->middleware('throttle:3,1,user-security-recovery')->block(10, 10)->name('security.passkeys.remove');
    Route::post('/{user}/revoke-sessions', [UsersController::class, 'revokeSessions'])->whereNumber('user')->middleware('throttle:12,1,user-administration')->block(10, 10)->name('sessions.revoke');
});
