<?php

use App\Http\Controllers\Api\V1\TeamsController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('teams')->group(function (): void {
    Route::get('/', [TeamsController::class, 'index'])->name('api.v1.teams.index');
    Route::get('/roles', [TeamsController::class, 'roleDirectory'])->name('api.v1.teams.roles.directory');
    Route::get('/candidates', [TeamsController::class, 'createCandidates'])->name('api.v1.teams.candidates');
    Route::post('/', [TeamsController::class, 'store'])->middleware('throttle:12,1,teams-write')->block(10, 10)->name('api.v1.teams.store');
    Route::prefix('{team}')->whereUuid('team')->group(function (): void {
        Route::get('/', [TeamsController::class, 'show'])->name('api.v1.teams.show');
        Route::get('/candidates', [TeamsController::class, 'candidates'])->name('api.v1.teams.members.candidates');
        Route::get('/members', [TeamsController::class, 'members'])->name('api.v1.teams.members.index');
        Route::get('/members/{membership}', [TeamsController::class, 'memberInspector'])->whereUuid('membership')->name('api.v1.teams.members.inspector');
        Route::get('/roles', [TeamsController::class, 'roles'])->name('api.v1.teams.roles.index');
        Route::get('/roles/{role}', [TeamsController::class, 'showRole'])->whereUuid('role')->name('api.v1.teams.roles.show');
        Route::get('/role-options', [TeamsController::class, 'roleOptions'])->name('api.v1.teams.role-options.index');
        Route::get('/activity', [TeamsController::class, 'activity'])->name('api.v1.teams.activity');
        Route::get('/audit', [TeamsController::class, 'audit'])->name('api.v1.teams.audit');
        Route::middleware('throttle:12,1,teams-write')->group(function (): void {
            Route::patch('/', [TeamsController::class, 'update'])->block(10, 10)->name('api.v1.teams.update');
            Route::post('/archive', [TeamsController::class, 'archive'])->block(10, 10)->name('api.v1.teams.archive');
            Route::post('/restore', [TeamsController::class, 'restore'])->block(10, 10)->name('api.v1.teams.restore');
            Route::post('/members', [TeamsController::class, 'assign'])->block(10, 10)->name('api.v1.teams.members.store');
            Route::patch('/members/{membership}', [TeamsController::class, 'updateMember'])->whereUuid('membership')->block(10, 10)->name('api.v1.teams.members.update');
            Route::post('/members/{membership}/remove', [TeamsController::class, 'removeMember'])->whereUuid('membership')->block(10, 10)->name('api.v1.teams.members.remove');
            Route::post('/roles', [TeamsController::class, 'storeRole'])->block(10, 10)->name('api.v1.teams.roles.store');
            Route::patch('/roles/{role}', [TeamsController::class, 'updateRole'])->whereUuid('role')->block(10, 10)->name('api.v1.teams.roles.update');
            Route::post('/roles/{role}/archive', [TeamsController::class, 'archiveRole'])->whereUuid('role')->block(10, 10)->name('api.v1.teams.roles.archive');
            Route::post('/roles/{role}/restore', [TeamsController::class, 'restoreRole'])->whereUuid('role')->block(10, 10)->name('api.v1.teams.roles.restore');
        });
    });
});
