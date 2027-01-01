<?php

use App\Http\Controllers\Api\V1\UserController;
use App\Http\Controllers\Api\V1\UserDirectoryExportController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::prefix('users')->name('api.v1.users.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/', [UserController::class, 'index'])->name('index');
    Route::post('/export', UserDirectoryExportController::class)->middleware('throttle:5,1,user-directory-export')->block(10, 10)->name('export');
    Route::get('/{user}', [UserController::class, 'show'])->whereUuid('user')->name('show');
    Route::patch('/{user}/app-roles', [UserController::class, 'updateAppRoles'])->whereUuid('user')->middleware('throttle:12,1,user-administration')->block(10, 10)->name('app-roles.update');
    Route::patch('/{user}/status', [UserController::class, 'updateStatus'])->whereUuid('user')->middleware('throttle:12,1,user-administration')->block(10, 10)->name('status.update');
    Route::post('/{user}/reset-authenticator', [UserController::class, 'resetAuthenticator'])->whereUuid('user')->middleware('throttle:3,1,user-security-recovery')->block(10, 10)->name('security.authenticator.reset');
    Route::post('/{user}/remove-passkeys', [UserController::class, 'removePasskeys'])->whereUuid('user')->middleware('throttle:3,1,user-security-recovery')->block(10, 10)->name('security.passkeys.remove');
    Route::post('/{user}/revoke-sessions', [UserController::class, 'revokeSessions'])->whereUuid('user')->middleware('throttle:12,1,user-administration')->block(10, 10)->name('sessions.revoke');
});
