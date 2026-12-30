<?php

use App\Http\Controllers\Api\V1\AccessRequestController;
use App\Http\Controllers\Api\V1\InvitationController;
use App\Http\Controllers\Api\V1\JoinCodeController;
use App\Http\Controllers\Api\V1\RegistrationDefaultAccessController;
use App\Http\Controllers\Api\V1\TeamResetAssistanceController;
use App\Http\Middleware\PortalAuthBoundary;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\RegisteredUserController;

Route::middleware([PortalAuthBoundary::class, 'auth:web'])->group(function (): void {
    Route::post('/teams/{team}/members/{user}/reset-email', TeamResetAssistanceController::class)->whereUuid('team')->whereNumber('user')->middleware('throttle:6,1,team-reset-assistance')->block(10, 10);
    Route::post('/access/default-assignment', [RegistrationDefaultAccessController::class, 'activate'])->middleware('throttle:6,1,default-access-admission')->block(10, 10);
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

Route::post('/invitations/register', [RegisteredUserController::class, 'store'])->middleware(['throttle:portal-recovery', PortalAuthBoundary::class.':invitation-register'])->block(10, 10);

Route::middleware([PortalAuthBoundary::class])->prefix('invitations')->group(function (): void {
    Route::post('/prepare', [InvitationController::class, 'prepare'])->middleware('throttle:10,1,invitation-prepare')->block(10, 10);
    Route::delete('/prepare', [InvitationController::class, 'clear'])->middleware('throttle:12,1,invitation-clear')->block(10, 10);
    Route::middleware('auth:web')->group(function (): void {
        Route::get('/review', [InvitationController::class, 'review'])->middleware('throttle:20,1,invitation-review');
        Route::post('/accept', [InvitationController::class, 'accept'])->middleware('throttle:6,1,invitation-decision')->block(10, 10);
        Route::post('/decline', [InvitationController::class, 'decline'])->middleware('throttle:6,1,invitation-decision')->block(10, 10);
    });
});

Route::middleware([PortalAuthBoundary::class, 'auth:web'])->group(function (): void {
    Route::prefix('users/invitations')->group(function (): void {
        Route::post('/export', [InvitationController::class, 'export'])->middleware('throttle:5,1,invitation-export')->block(10, 10);
        Route::get('/', [InvitationController::class, 'index']);
        Route::get('/recipients', [InvitationController::class, 'recipients'])->middleware('throttle:20,1,invitation-recipient');
        Route::get('/roles', [InvitationController::class, 'roles'])->middleware('throttle:20,1,invitation-roles');
        Route::post('/', [InvitationController::class, 'issue'])->middleware('throttle:6,1,invitation-issue')->block(10, 10);
        Route::post('/{id}/revoke', [InvitationController::class, 'appRevoke'])->whereUuid('id')->middleware('throttle:6,1,invitation-revoke')->block(10, 10);
        Route::post('/{id}/rotate', [InvitationController::class, 'appRotate'])->whereUuid('id')->middleware('throttle:6,1,invitation-rotate')->block(10, 10);
    });
    Route::prefix('teams/{team}/join-codes')->whereUuid('team')->group(function (): void {
        Route::get('/', [JoinCodeController::class, 'index']);
        Route::get('/roles', [JoinCodeController::class, 'roles'])->middleware('throttle:20,1,join-code-roles');
        Route::post('/', [JoinCodeController::class, 'issue'])->middleware('throttle:6,1,join-code-issue')->block(10, 10);
        Route::post('/{id}/rotate', [JoinCodeController::class, 'rotate'])->whereUuid('id')->middleware('throttle:6,1,join-code-rotate')->block(10, 10);
        Route::post('/{id}/revoke', [JoinCodeController::class, 'revoke'])->whereUuid('id')->middleware('throttle:6,1,join-code-revoke')->block(10, 10);
    });
    Route::prefix('teams/{team}/invitations')->whereUuid('team')->group(function (): void {
        Route::get('/', [InvitationController::class, 'index']);
        Route::get('/recipients', [InvitationController::class, 'recipients'])->middleware('throttle:20,1,invitation-recipient');
        Route::get('/roles', [InvitationController::class, 'roles'])->middleware('throttle:20,1,invitation-roles');
        Route::post('/', [InvitationController::class, 'issue'])->middleware('throttle:6,1,invitation-issue')->block(10, 10);
        Route::post('/{id}/revoke', [InvitationController::class, 'teamRevoke'])->whereUuid('id')->middleware('throttle:6,1,invitation-revoke')->block(10, 10);
        Route::post('/{id}/rotate', [InvitationController::class, 'teamRotate'])->whereUuid('id')->middleware('throttle:6,1,invitation-rotate')->block(10, 10);
    });
});
