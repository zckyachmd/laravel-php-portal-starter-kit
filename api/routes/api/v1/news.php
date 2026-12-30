<?php

use App\Http\Controllers\Api\V1\NewsController;
use App\Http\Controllers\Api\V1\NewsSettingsController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use App\Http\Middleware\RequireTeamWorkspace;
use Illuminate\Support\Facades\Route;

$news = static function (): void {
    Route::get('/', [NewsController::class, 'index'])->middleware('throttle:60,1,news-list')->name('index');
    Route::post('/read', [NewsController::class, 'markRead'])->middleware('throttle:30,1,news-read')->block(10, 10)->name('read');
    Route::get('/dashboard', [NewsController::class, 'dashboard'])->middleware('throttle:30,1,news-dashboard')->name('dashboard');
    Route::get('/manage', [NewsController::class, 'managementIndex'])->middleware('throttle:60,1,news-management')->name('manage.index');
    Route::get('/manage/options', [NewsController::class, 'options'])->middleware('throttle:30,1,news-options')->name('manage.options');
    Route::post('/manage', [NewsController::class, 'create'])->middleware('throttle:12,1,news-write')->block(10, 10)->name('manage.create');
    Route::get('/manage/{id}/delivery', [NewsController::class, 'delivery'])->whereUuid('id')->middleware('throttle:30,1,news-delivery')->name('manage.delivery');
    Route::get('/manage/{id}', [NewsController::class, 'managementShow'])->whereUuid('id')->middleware('throttle:60,1,news-management')->name('manage.show');
    Route::patch('/manage/{id}', [NewsController::class, 'update'])->whereUuid('id')->middleware('throttle:12,1,news-write')->block(10, 10)->name('manage.update');
    Route::post('/manage/{id}/{action}/review', [NewsController::class, 'review'])->whereUuid('id')->whereIn('action', ['publish', 'archive'])->middleware('throttle:12,1,news-review')->block(10, 10)->name('manage.review');
    Route::post('/manage/{id}/{action}/commit', [NewsController::class, 'commit'])->whereUuid('id')->whereIn('action', ['publish', 'archive'])->middleware('throttle:6,1,news-commit')->block(10, 10)->name('manage.commit');
    Route::get('/{id}', [NewsController::class, 'show'])->whereUuid('id')->middleware('throttle:60,1,news-detail')->name('show');
};

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('news')->name('api.v1.news.')->group($news);
Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequireTeamWorkspace::class])->prefix('workspace/{team}/news')->whereUuid('team')->name('api.v1.workspace.news.')->group($news);
Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('settings/modules/news')->name('api.v1.settings.modules.news.')->group(function (): void {
    Route::get('/', [NewsSettingsController::class, 'show'])->name('show');
    Route::post('/review', [NewsSettingsController::class, 'review'])->middleware('throttle:12,1,news-settings-review')->block(10, 10)->name('review');
    Route::post('/commit', [NewsSettingsController::class, 'commit'])->middleware('throttle:6,1,news-settings-commit')->block(10, 10)->name('commit');
});
