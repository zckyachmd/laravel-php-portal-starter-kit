<?php

use App\Http\Controllers\Api\V1\MailDeliveryController;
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
        Route::get('/event/{id}', [OperationsController::class, 'show'])->where('id', '[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}')->middleware('throttle:60,1,operations-detail');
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
        Route::get('/event/{id}', [OperationsController::class, 'show'])->where('id', '[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}')->middleware('throttle:60,1,operations-detail');
    });
});

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('operations/email-delivery')->group(function (): void {
    Route::get('/', [MailDeliveryController::class, 'index'])->middleware('throttle:60,1,mail-delivery-list');
    Route::get('/{delivery}', [MailDeliveryController::class, 'show'])->whereUuid('delivery')->middleware('throttle:60,1,mail-delivery-detail');
    Route::post('/{delivery}/preview', [MailDeliveryController::class, 'preview'])->whereUuid('delivery')->middleware('throttle:5,1,mail-delivery-preview')->block(10, 10);
    Route::get('/{delivery}/recipients/{kind}', [MailDeliveryController::class, 'recipients'])->whereUuid('delivery')->whereIn('kind', ['to', 'cc'])->middleware('throttle:60,1,mail-delivery-recipients');
    Route::post('/{delivery}/{action}', [MailDeliveryController::class, 'reissue'])->whereUuid('delivery')->whereIn('action', ['retry', 'resend'])->middleware('throttle:5,1,mail-delivery-reissue')->block(10, 10);
    Route::post('/{delivery}/bcc', [MailDeliveryController::class, 'bcc'])->whereUuid('delivery')->middleware('throttle:12,1,mail-delivery-bcc')->block(10, 10);
    Route::post('/{delivery}/recipients/{recipient}/reveal', [MailDeliveryController::class, 'reveal'])->whereUuid('delivery')->whereUuid('recipient')->middleware('throttle:12,1,mail-delivery-reveal')->block(10, 10);
});
