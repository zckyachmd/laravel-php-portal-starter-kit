<?php

use App\Http\Controllers\Api\V1\AppRolesController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::prefix('roles')->name('api.v1.roles.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/', [AppRolesController::class, 'index'])->name('index');
    Route::get('/{role}', [AppRolesController::class, 'show'])->whereNumber('role')->name('show');
    Route::get('/{role}/assignments', [AppRolesController::class, 'assignments'])->whereNumber('role')->name('assignments');
    Route::middleware('throttle:12,1,app-roles')->group(function (): void {
        Route::post('/', [AppRolesController::class, 'store'])->block(10, 10)->name('store');
        Route::patch('/{role}', [AppRolesController::class, 'update'])->whereNumber('role')->block(10, 10)->name('update');
        Route::post('/{role}/archive', [AppRolesController::class, 'archive'])->whereNumber('role')->block(10, 10)->name('archive');
        Route::post('/{role}/restore', [AppRolesController::class, 'restore'])->whereNumber('role')->block(10, 10)->name('restore');
    });
});
