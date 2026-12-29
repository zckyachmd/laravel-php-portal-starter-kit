<?php

use App\Http\Controllers\Api\V1\AccessRequestController;
use App\Http\Controllers\Api\V1\TeamResetAssistanceController;
use App\Http\Middleware\PortalAuthBoundary;
use Illuminate\Support\Facades\Route;

Route::middleware([PortalAuthBoundary::class, 'auth:web'])->group(function (): void {
    Route::post('/teams/{team}/members/{user}/reset-email', TeamResetAssistanceController::class)->whereUuid('team')->whereNumber('user')->middleware('throttle:6,1,team-reset-assistance')->block(10, 10);
    Route::get('/access/request', [AccessRequestController::class, 'own']);
    Route::get('/access/request/targets', [AccessRequestController::class, 'targets']);
    Route::post('/access/request', [AccessRequestController::class, 'create'])->middleware('throttle:12,1,access-request')->block(10, 10);
    Route::delete('/access/request/{id}', [AccessRequestController::class, 'cancel'])->whereUuid('id')->middleware('throttle:12,1,access-request')->block(10, 10);
    Route::get('/users/access-requests', [AccessRequestController::class, 'appIndex']);
    Route::get('/users/access-requests/{id}/roles', [AccessRequestController::class, 'appRoles'])->whereUuid('id');
    Route::post('/users/access-requests/{id}/review', [AccessRequestController::class, 'appReview'])->whereUuid('id')->middleware('throttle:12,1,review-access')->block(10, 10);
    Route::get('/teams/{team}/access-requests', [AccessRequestController::class, 'teamIndex'])->whereUuid('team');
    Route::get('/teams/{team}/access-requests/{id}/roles', [AccessRequestController::class, 'teamRoles'])->whereUuid(['team', 'id']);
    Route::post('/teams/{team}/access-requests/{id}/review', [AccessRequestController::class, 'teamReview'])->whereUuid(['team', 'id'])->middleware('throttle:12,1,review-access')->block(10, 10);
});
