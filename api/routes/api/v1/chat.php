<?php

use App\Enums\Installation\TeamsMode;
use App\Http\Controllers\Api\V1\ChatDirectController;
use App\Http\Controllers\Api\V1\ChatSettingsController;
use App\Http\Controllers\Api\V1\ChatSpaceController;
use App\Http\Controllers\Api\V1\ChatSpaceLifecycleController;
use App\Http\Controllers\Api\V1\ChatSpaceMessageController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use App\Http\Middleware\RequireTeamWorkspace;
use App\Support\Installation\ProductProfile;
use Illuminate\Support\Facades\Route;

// Missing/template profiles have no Chat routes; Artisan can configure an offline checkout.
if (! is_array(config('product')) || config('product.product_id') === ProductProfile::TEMPLATE_PRODUCT_ID) {
    return;
}

// Routes are source-registered for the immutable install mode only. Canonical AddonPolicy denies OFF/unready.
if (ProductProfile::teamsMode() === TeamsMode::SingleWorkspace) {
    Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('chat')->name('api.v1.chat.')->group(function (): void {
        Route::get('/direct-conversations', [ChatDirectController::class, 'indexApp'])->middleware('throttle:30,1,chat-directory')->name('direct.index');
        Route::get('/direct-recipients', [ChatDirectController::class, 'recipientsApp'])->middleware('throttle:20,1,chat-recipient')->name('direct.recipients');
        Route::post('/direct-conversations/{conversation}/readmit', [ChatDirectController::class, 'readmitApp'])->whereUuid('conversation')->middleware('throttle:12,1,chat-readmit')->block(10, 10)->name('direct.readmit');
        Route::post('/direct-conversations', [ChatDirectController::class, 'createApp'])->middleware('throttle:12,1,chat-create')->block(10, 10)->name('direct.create');
        Route::get('/direct-conversations/{conversation}/typing', [ChatDirectController::class, 'typingApp'])->whereUuid('conversation')->middleware('throttle:60,1,chat-typing-read')->name('typing.show');
        Route::post('/direct-conversations/{conversation}/typing', [ChatDirectController::class, 'typingApp'])->whereUuid('conversation')->middleware('throttle:60,1,chat-typing-write')->name('typing.update');
        Route::post('/direct-conversations/{conversation}/read', [ChatDirectController::class, 'markReadApp'])->whereUuid('conversation')->middleware('throttle:60,1,chat-read-marker')->block(10, 10)->name('messages.read');
        Route::get('/direct-conversations/{conversation}/messages', [ChatDirectController::class, 'readApp'])->whereUuid('conversation')->middleware('throttle:30,1,chat-history')->name('messages.index');
        Route::post('/direct-conversations/{conversation}/messages', [ChatDirectController::class, 'sendApp'])->whereUuid('conversation')->middleware('throttle:60,1,chat-send')->block(10, 10)->name('messages.store');
        Route::patch('/direct-conversations/{conversation}/messages/{message}', [ChatDirectController::class, 'editApp'])->whereUuid(['conversation', 'message'])->middleware('throttle:20,1,chat-edit')->block(10, 10)->name('messages.update');
        Route::delete('/direct-conversations/{conversation}/messages/{message}', [ChatDirectController::class, 'deleteApp'])->whereUuid(['conversation', 'message'])->middleware('throttle:20,1,chat-delete')->block(10, 10)->name('messages.destroy');
    });
} else {
    Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequireTeamWorkspace::class])->prefix('workspace/{team}/chat')->whereUuid('team')->name('api.v1.workspace.chat.')->group(function (): void {
        Route::get('/spaces', [ChatSpaceController::class, 'index'])->middleware('throttle:30,1,chat-spaces')->name('spaces.index');
        Route::get('/spaces/directory', [ChatSpaceController::class, 'directory'])->middleware('throttle:20,1,chat-spaces-directory')->name('spaces.directory');
        Route::post('/spaces', [ChatSpaceController::class, 'create'])->middleware('throttle:12,1,chat-spaces-create')->block(10, 10)->name('spaces.create');
        Route::post('/spaces/{space}/join', [ChatSpaceController::class, 'join'])->whereUuid('space')->middleware('throttle:12,1,chat-spaces-join')->block(10, 10)->name('spaces.join');
        Route::get('/spaces/invitations', [ChatSpaceLifecycleController::class, 'incoming'])->middleware('throttle:30,1,chat-space-incoming')->name('spaces.invitations.index');
        Route::get('/spaces/{space}/members', [ChatSpaceLifecycleController::class, 'members'])->whereUuid('space')->middleware('throttle:30,1,chat-space-members')->name('spaces.members.index');
        Route::get('/spaces/{space}/recipients', [ChatSpaceLifecycleController::class, 'recipients'])->whereUuid('space')->middleware('throttle:20,1,chat-space-recipients')->name('spaces.recipients.index');
        Route::get('/spaces/{space}/typing', [ChatSpaceLifecycleController::class, 'typing'])->whereUuid('space')->middleware('throttle:120,1,chat-space-typing-read')->name('spaces.typing.show');
        Route::post('/spaces/{space}/typing', [ChatSpaceLifecycleController::class, 'typing'])->whereUuid('space')->middleware('throttle:60,1,chat-space-typing-write')->name('spaces.typing.update');
        Route::post('/spaces/{space}/readmit', [ChatSpaceLifecycleController::class, 'readmit'])->whereUuid('space')->middleware('throttle:12,1,chat-space-readmit')->block(10, 10)->name('spaces.readmit');
        Route::patch('/spaces/{space}', [ChatSpaceLifecycleController::class, 'rename'])->whereUuid('space')->middleware('throttle:12,1,chat-space-rename')->block(10, 10)->name('spaces.rename');
        Route::post('/spaces/{space}/archive', [ChatSpaceLifecycleController::class, 'archive'])->whereUuid('space')->middleware('throttle:12,1,chat-space-archive')->block(10, 10)->name('spaces.archive');
        Route::post('/spaces/{space}/leave', [ChatSpaceLifecycleController::class, 'leave'])->whereUuid('space')->middleware('throttle:12,1,chat-space-leave')->block(10, 10)->name('spaces.leave');
        Route::post('/spaces/{space}/invitations', [ChatSpaceLifecycleController::class, 'invite'])->whereUuid('space')->middleware('throttle:20,1,chat-space-invite')->block(10, 10)->name('spaces.invitations.create');
        Route::post('/spaces/{space}/invitations/{invitation}/accept', [ChatSpaceLifecycleController::class, 'accept'])->whereUuid(['space', 'invitation'])->middleware('throttle:12,1,chat-space-accept')->block(10, 10)->name('spaces.invitations.accept');
        Route::post('/spaces/{space}/invitations/{invitation}/decline', [ChatSpaceLifecycleController::class, 'decline'])->whereUuid(['space', 'invitation'])->middleware('throttle:12,1,chat-space-decline')->block(10, 10)->name('spaces.invitations.decline');
        Route::post('/spaces/{space}/invitations/{invitation}/revoke', [ChatSpaceLifecycleController::class, 'revoke'])->whereUuid(['space', 'invitation'])->middleware('throttle:12,1,chat-space-revoke')->block(10, 10)->name('spaces.invitations.revoke');
        Route::post('/spaces/{space}/transfer', [ChatSpaceLifecycleController::class, 'transfer'])->whereUuid('space')->middleware('throttle:12,1,chat-space-transfer')->block(10, 10)->name('spaces.transfer');
        Route::delete('/spaces/{space}/members/{participant}', [ChatSpaceLifecycleController::class, 'remove'])->whereUuid(['space', 'participant'])->middleware('throttle:12,1,chat-space-remove')->block(10, 10)->name('spaces.members.remove');
        Route::post('/spaces/{space}/read', [ChatSpaceMessageController::class, 'markRead'])->whereUuid('space')->middleware('throttle:60,1,chat-read-marker')->block(10, 10)->name('spaces.messages.read');
        Route::get('/spaces/{space}/messages', [ChatSpaceMessageController::class, 'index'])->whereUuid('space')->middleware('throttle:30,1,chat-space-history')->name('spaces.messages.index');
        Route::post('/spaces/{space}/messages', [ChatSpaceMessageController::class, 'store'])->whereUuid('space')->middleware('throttle:60,1,chat-space-send')->block(10, 10)->name('spaces.messages.store');
        Route::patch('/spaces/{space}/messages/{message}', [ChatSpaceMessageController::class, 'update'])->whereUuid(['space', 'message'])->middleware('throttle:20,1,chat-space-edit')->block(10, 10)->name('spaces.messages.update');
        Route::delete('/spaces/{space}/messages/{message}', [ChatSpaceMessageController::class, 'destroy'])->whereUuid(['space', 'message'])->middleware('throttle:20,1,chat-space-delete')->block(10, 10)->name('spaces.messages.destroy');
        Route::get('/direct-conversations', [ChatDirectController::class, 'indexTeam'])->middleware('throttle:30,1,chat-directory')->name('direct.index');
        Route::get('/direct-recipients', [ChatDirectController::class, 'recipientsTeam'])->middleware('throttle:20,1,chat-recipient')->name('direct.recipients');
        Route::post('/direct-conversations/{conversation}/readmit', [ChatDirectController::class, 'readmitTeam'])->whereUuid('conversation')->middleware('throttle:12,1,chat-readmit')->block(10, 10)->name('direct.readmit');
        Route::post('/direct-conversations', [ChatDirectController::class, 'createTeam'])->middleware('throttle:12,1,chat-create')->block(10, 10)->name('direct.create');
        Route::get('/direct-conversations/{conversation}/typing', [ChatDirectController::class, 'typingTeam'])->whereUuid('conversation')->middleware('throttle:60,1,chat-typing-read')->name('typing.show');
        Route::post('/direct-conversations/{conversation}/typing', [ChatDirectController::class, 'typingTeam'])->whereUuid('conversation')->middleware('throttle:60,1,chat-typing-write')->name('typing.update');
        Route::post('/direct-conversations/{conversation}/read', [ChatDirectController::class, 'markReadTeam'])->whereUuid('conversation')->middleware('throttle:60,1,chat-read-marker')->block(10, 10)->name('messages.read');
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
