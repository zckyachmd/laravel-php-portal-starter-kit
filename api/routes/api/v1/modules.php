<?php

use App\Http\Controllers\Api\V1\ModulesController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/navigation', [ModulesController::class, 'navigation'])->name('api.v1.navigation');
    Route::get('/modules', [ModulesController::class, 'show'])->name('api.v1.modules.show');
    Route::patch('/modules/navigation', [ModulesController::class, 'update'])->middleware('throttle:12,1,navigation-settings')->block(10, 10)->name('api.v1.modules.navigation.update');
});
