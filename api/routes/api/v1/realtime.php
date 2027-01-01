<?php

use App\Http\Controllers\Api\V1\RealtimeController;
use App\Http\Middleware\PortalAuthBoundary;
use Illuminate\Support\Facades\Route;

Route::prefix('realtime')->name('api.v1.realtime.')->middleware([PortalAuthBoundary::class, 'auth:sanctum'])->group(function (): void {
    Route::get('/channel', [RealtimeController::class, 'channel'])->middleware('throttle:30,1,realtime')->name('channel');
    Route::post('/channel', [RealtimeController::class, 'authorizeChannel'])->middleware('throttle:30,1,realtime')->name('authorize');
    Route::post('/presence', [RealtimeController::class, 'presence'])->middleware('throttle:60,1,presence')->name('presence');
});
