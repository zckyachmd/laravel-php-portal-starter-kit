<?php

use App\Http\Controllers\Api\V1\TeamController;
use App\Http\Controllers\Api\V1\TeamHistoryController;
use App\Http\Controllers\Api\V1\TeamLookupController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('teams')->group(function (): void {
    Route::get('/', [TeamController::class, 'index'])->name('api.v1.teams.index');
    Route::get('/roles', [TeamController::class, 'roleDirectory'])->name('api.v1.teams.roles.directory');
    Route::get('/candidates', [TeamLookupController::class, 'createCandidates'])->name('api.v1.teams.candidates');
    Route::post('/', [TeamController::class, 'store'])->middleware('throttle:12,1,teams-write')->block(10, 10)->name('api.v1.teams.store');
    Route::prefix('{team}')->whereUuid('team')->group(function (): void {
        Route::get('/', [TeamController::class, 'show'])->name('api.v1.teams.show');
        Route::get('/candidates', [TeamLookupController::class, 'candidates'])->name('api.v1.teams.members.candidates');
        Route::get('/members', [TeamController::class, 'members'])->name('api.v1.teams.members.index');
        Route::get('/members/{membership}', [TeamController::class, 'memberInspector'])->whereUuid('membership')->name('api.v1.teams.members.inspector');
        Route::get('/roles', [TeamController::class, 'roles'])->name('api.v1.teams.roles.index');
        Route::get('/roles/{role}', [TeamController::class, 'showRole'])->whereUuid('role')->name('api.v1.teams.roles.show');
        Route::get('/role-options', [TeamLookupController::class, 'roleOptions'])->name('api.v1.teams.role-options.index');
        Route::get('/activity', [TeamHistoryController::class, 'activity'])->name('api.v1.teams.activity');
        Route::get('/audit', [TeamHistoryController::class, 'audit'])->name('api.v1.teams.audit');
        Route::middleware('throttle:12,1,teams-write')->group(function (): void {
            Route::patch('/', [TeamController::class, 'update'])->block(10, 10)->name('api.v1.teams.update');
            Route::post('/archive', [TeamController::class, 'archive'])->block(10, 10)->name('api.v1.teams.archive');
            Route::post('/restore', [TeamController::class, 'restore'])->block(10, 10)->name('api.v1.teams.restore');
            Route::post('/members', [TeamController::class, 'assign'])->block(10, 10)->name('api.v1.teams.members.store');
            Route::patch('/members/{membership}', [TeamController::class, 'updateMember'])->whereUuid('membership')->block(10, 10)->name('api.v1.teams.members.update');
            Route::post('/members/{membership}/remove', [TeamController::class, 'removeMember'])->whereUuid('membership')->block(10, 10)->name('api.v1.teams.members.remove');
            Route::post('/roles', [TeamController::class, 'storeRole'])->block(10, 10)->name('api.v1.teams.roles.store');
            Route::patch('/roles/{role}', [TeamController::class, 'updateRole'])->whereUuid('role')->block(10, 10)->name('api.v1.teams.roles.update');
            Route::post('/roles/{role}/archive', [TeamController::class, 'archiveRole'])->whereUuid('role')->block(10, 10)->name('api.v1.teams.roles.archive');
            Route::post('/roles/{role}/restore', [TeamController::class, 'restoreRole'])->whereUuid('role')->block(10, 10)->name('api.v1.teams.roles.restore');
        });
    });
});
