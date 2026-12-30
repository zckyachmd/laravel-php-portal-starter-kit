<?php

use App\Http\Controllers\Api\V1\ChatDirectController;
use App\Http\Controllers\Api\V1\ChatSettingsController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use App\Http\Middleware\RequireTeamWorkspace;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use Illuminate\Support\Facades\Route;

// Routes are source-registered for the immutable install mode only. Canonical AddonPolicy denies OFF/unready.
if (ProductProfile::teamsMode() === TeamsMode::SingleWorkspace) {
    Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('chat')->name('api.v1.chat.')->group(function (): void {
        Route::get('/direct-conversations', [ChatDirectController::class, 'indexApp'])->middleware('throttle:30,1,chat-directory')->name('direct.index');
        Route::get('/direct-recipients', [ChatDirectController::class, 'recipientsApp'])->middleware('throttle:20,1,chat-recipient')->name('direct.recipients');
        Route::post('/direct-conversations/{conversation}/readmit', [ChatDirectController::class, 'readmitApp'])->whereUuid('conversation')->middleware('throttle:12,1,chat-readmit')->block(10, 10)->name('direct.readmit');
        Route::post('/direct-conversations', [ChatDirectController::class, 'createApp'])->middleware('throttle:12,1,chat-create')->block(10, 10)->name('direct.create');
        Route::get('/direct-conversations/{conversation}/messages', [ChatDirectController::class, 'readApp'])->whereUuid('conversation')->middleware('throttle:30,1,chat-history')->name('messages.index');
        Route::post('/direct-conversations/{conversation}/messages', [ChatDirectController::class, 'sendApp'])->whereUuid('conversation')->middleware('throttle:60,1,chat-send')->block(10, 10)->name('messages.store');
        Route::patch('/direct-conversations/{conversation}/messages/{message}', [ChatDirectController::class, 'editApp'])->whereUuid(['conversation', 'message'])->middleware('throttle:20,1,chat-edit')->block(10, 10)->name('messages.update');
        Route::delete('/direct-conversations/{conversation}/messages/{message}', [ChatDirectController::class, 'deleteApp'])->whereUuid(['conversation', 'message'])->middleware('throttle:20,1,chat-delete')->block(10, 10)->name('messages.destroy');
    });
} else {
    Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequireTeamWorkspace::class])->prefix('workspace/{team}/chat')->whereUuid('team')->name('api.v1.workspace.chat.')->group(function (): void {
        Route::get('/direct-conversations', [ChatDirectController::class, 'indexTeam'])->middleware('throttle:30,1,chat-directory')->name('direct.index');
        Route::get('/direct-recipients', [ChatDirectController::class, 'recipientsTeam'])->middleware('throttle:20,1,chat-recipient')->name('direct.recipients');
        Route::post('/direct-conversations/{conversation}/readmit', [ChatDirectController::class, 'readmitTeam'])->whereUuid('conversation')->middleware('throttle:12,1,chat-readmit')->block(10, 10)->name('direct.readmit');
        Route::post('/direct-conversations', [ChatDirectController::class, 'createTeam'])->middleware('throttle:12,1,chat-create')->block(10, 10)->name('direct.create');
        Route::get('/direct-conversations/{conversation}/messages', [ChatDirectController::class, 'readTeam'])->whereUuid('conversation')->middleware('throttle:30,1,chat-history')->name('messages.index');
        Route::post('/direct-conversations/{conversation}/messages', [ChatDirectController::class, 'sendTeam'])->whereUuid('conversation')->middleware('throttle:60,1,chat-send')->block(10, 10)->name('messages.store');
        Route::patch('/direct-conversations/{conversation}/messages/{message}', [ChatDirectController::class, 'editTeam'])->whereUuid(['conversation', 'message'])->middleware('throttle:20,1,chat-edit')->block(10, 10)->name('messages.update');
        Route::delete('/direct-conversations/{conversation}/messages/{message}', [ChatDirectController::class, 'deleteTeam'])->whereUuid(['conversation', 'message'])->middleware('throttle:20,1,chat-delete')->block(10, 10)->name('messages.destroy');
    });
}

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('settings/modules/chat')->name('api.v1.settings.modules.chat.')->group(function (): void {
    Route::get('/', [ChatSettingsController::class, 'show'])->name('show');
    Route::post('/review', [ChatSettingsController::class, 'review'])->middleware('throttle:12,1,chat-settings-review')->block(10, 10)->name('review');
    Route::post('/commit', [ChatSettingsController::class, 'commit'])->middleware('throttle:12,1,chat-settings-commit')->block(10, 10)->name('commit');
});
