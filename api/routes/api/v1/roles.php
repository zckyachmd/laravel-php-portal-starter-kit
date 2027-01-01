<?php

use App\Http\Controllers\Api\V1\AppRoleController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::prefix('roles')->name('api.v1.roles.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/', [AppRoleController::class, 'index'])->name('index');
    Route::get('/{role}', [AppRoleController::class, 'show'])->whereNumber('role')->name('show');
    Route::get('/{role}/assignments', [AppRoleController::class, 'assignments'])->whereNumber('role')->name('assignments');
    Route::middleware('throttle:12,1,app-roles')->group(function (): void {
        Route::post('/', [AppRoleController::class, 'store'])->block(10, 10)->name('store');
        Route::patch('/{role}', [AppRoleController::class, 'update'])->whereNumber('role')->block(10, 10)->name('update');
        Route::post('/{role}/archive', [AppRoleController::class, 'archive'])->whereNumber('role')->block(10, 10)->name('archive');
        Route::post('/{role}/restore', [AppRoleController::class, 'restore'])->whereNumber('role')->block(10, 10)->name('restore');
    });
});
