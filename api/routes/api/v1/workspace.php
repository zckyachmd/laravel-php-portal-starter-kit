<?php

use App\Http\Controllers\Api\V1\AccessRequestController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\InvitationController;
use App\Http\Controllers\Api\V1\JoinCodeController;
use App\Http\Controllers\Api\V1\TeamController;
use App\Http\Controllers\Api\V1\TeamHistoryController;
use App\Http\Controllers\Api\V1\TeamLookupController;
use App\Http\Controllers\Api\V1\TeamWorkspaceController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequireTeamWorkspace;
use Illuminate\Support\Facades\Route;

// No global App Console permissions are effective in this route context.
Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequireTeamWorkspace::class])->prefix('workspace')->name('api.v1.workspace.')->group(function (): void {
    Route::get('/', [TeamWorkspaceController::class, 'index'])->name('index');
    Route::prefix('{team}')->whereUuid('team')->group(function (): void {
        Route::get('/', [TeamController::class, 'show'])->name('show');
        Route::get('/dashboard/summary', [DashboardController::class, 'teamSummary'])->middleware('throttle:30,1,dashboard-summary')->name('dashboard.summary');
        Route::get('/candidates', [TeamLookupController::class, 'candidates'])->name('members.candidates');
        Route::get('/members', [TeamController::class, 'members'])->name('members.index');
        Route::get('/members/{membership}', [TeamController::class, 'memberInspector'])->whereUuid('membership')->name('members.inspector');
        Route::get('/role-options', [TeamLookupController::class, 'roleOptions'])->name('role-options.index');
        Route::get('/activity', [TeamHistoryController::class, 'activity'])->name('activity');
        Route::get('/audit', [TeamHistoryController::class, 'audit'])->name('audit');
        Route::prefix('join-codes')->name('join-codes.')->group(function (): void {
            Route::get('/', [JoinCodeController::class, 'index'])->name('index');
            Route::get('/roles', [JoinCodeController::class, 'roles'])->middleware('throttle:20,1,join-code-roles')->name('roles');
            Route::post('/', [JoinCodeController::class, 'issue'])->middleware('throttle:6,1,join-code-issue')->block(10, 10)->name('issue');
            Route::post('/{id}/rotate', [JoinCodeController::class, 'rotate'])->whereUuid('id')->middleware('throttle:6,1,join-code-rotate')->block(10, 10)->name('rotate');
            Route::post('/{id}/revoke', [JoinCodeController::class, 'revoke'])->whereUuid('id')->middleware('throttle:6,1,join-code-revoke')->block(10, 10)->name('revoke');
        });
        Route::prefix('invitations')->name('invitations.')->group(function (): void {
            Route::get('/', [InvitationController::class, 'index'])->name('index');
            Route::get('/recipients', [InvitationController::class, 'recipients'])->middleware('throttle:20,1,invitation-recipient')->name('recipients');
            Route::get('/roles', [InvitationController::class, 'roles'])->middleware('throttle:20,1,invitation-roles')->name('roles');
            Route::post('/', [InvitationController::class, 'issue'])->middleware('throttle:6,1,invitation-issue')->block(10, 10)->name('issue');
            Route::post('/{id}/revoke', [InvitationController::class, 'teamRevoke'])->whereUuid('id')->middleware('throttle:6,1,invitation-revoke')->block(10, 10)->name('revoke');
            Route::post('/{id}/rotate', [InvitationController::class, 'teamRotate'])->whereUuid('id')->middleware('throttle:6,1,invitation-rotate')->block(10, 10)->name('rotate');
        });
        Route::get('/access-requests', [AccessRequestController::class, 'teamIndex'])->name('requests.index');
        Route::get('/access-requests/{id}/roles', [AccessRequestController::class, 'teamRoles'])->whereUuid('id')->name('requests.roles');
        Route::middleware('throttle:12,1,teams-write')->group(function (): void {
            Route::post('/members', [TeamController::class, 'assign'])->block(10, 10)->name('members.store');
            Route::patch('/members/{membership}', [TeamController::class, 'updateMember'])->whereUuid('membership')->block(10, 10)->name('members.update');
            Route::post('/members/{membership}/remove', [TeamController::class, 'removeMember'])->whereUuid('membership')->block(10, 10)->name('members.remove');
        });
        Route::post('/access-requests/{id}/review', [AccessRequestController::class, 'teamReview'])->whereUuid('id')->middleware('throttle:12,1,review-access')->block(10, 10)->name('requests.review');
    });
});
