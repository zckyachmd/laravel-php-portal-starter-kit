<?php

use App\Http\Controllers\Api\V1\OperationsController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use App\Http\Middleware\RequireTeamWorkspace;
use Illuminate\Support\Facades\Route;

$operations = static function (): void {
    Route::get('/logs/scopes', [OperationsController::class, 'scopes']);
    Route::get('/analytics', [OperationsController::class, 'analytics'])->middleware('throttle:30,1,operations-analytics');
    Route::prefix('logs/{projection}')->whereIn('projection', ['activity', 'audit'])->group(function (): void {
        Route::get('/', [OperationsController::class, 'index'])->middleware('throttle:60,1,operations-logs');
        Route::get('/event/{id}', [OperationsController::class, 'show'])->where('id', '[a-z_]+:[A-Za-z0-9-]+')->middleware('throttle:60,1,operations-detail');
        Route::post('/export', [OperationsController::class, 'export'])->middleware('throttle:5,1,operations-export')->block(10, 10);
        Route::get('/export/{id}', [OperationsController::class, 'status'])->whereUuid('id')->middleware('throttle:60,1,operations-export-status');
        Route::get('/export/{id}/download', [OperationsController::class, 'download'])->whereUuid('id')->middleware('throttle:12,1,operations-export-download');
    });
};

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('operations')->group($operations);
Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequireTeamWorkspace::class])->prefix('workspace/{team}/operations')->whereUuid('team')->group($operations);

// App Console's exact Team logs do not inherit workspace membership permissions.
Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('teams/{team}/operations')->whereUuid('team')->group(function (): void {
    Route::get('/logs/scopes', [OperationsController::class, 'scopes']);
    Route::prefix('logs/{projection}')->whereIn('projection', ['activity', 'audit'])->group(function (): void {
        Route::get('/', [OperationsController::class, 'index'])->middleware('throttle:60,1,operations-logs');
        Route::get('/event/{id}', [OperationsController::class, 'show'])->where('id', '[a-z_]+:[A-Za-z0-9-]+')->middleware('throttle:60,1,operations-detail');
    });
});
