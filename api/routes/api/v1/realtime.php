<?php

use App\Http\Controllers\Api\V1\RealtimeController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::prefix('realtime')->name('api.v1.realtime.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class, 'throttle:30,1,realtime'])->group(function (): void {
    Route::get('/channel', [RealtimeController::class, 'channel'])->name('channel');
    Route::post('/channel', [RealtimeController::class, 'authorizeChannel'])->name('authorize');
});
