<?php

use App\Http\Controllers\Api\V1\AnnouncementController;
use App\Http\Controllers\Api\V1\AnnouncementSettingsController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use App\Http\Middleware\RequireTeamWorkspace;
use Illuminate\Support\Facades\Route;

$news = static function (): void {
    Route::get('/', [AnnouncementController::class, 'index'])->middleware('throttle:60,1,news-list')->name('index');
    Route::post('/read', [AnnouncementController::class, 'markRead'])->middleware('throttle:30,1,news-read')->block(10, 10)->name('read');
    Route::get('/dashboard', [AnnouncementController::class, 'dashboard'])->middleware('throttle:30,1,news-dashboard')->name('dashboard');
    Route::get('/manage', [AnnouncementController::class, 'managementIndex'])->middleware('throttle:60,1,news-management')->name('manage.index');
    Route::get('/manage/options', [AnnouncementController::class, 'options'])->middleware('throttle:30,1,news-options')->name('manage.options');
    Route::post('/manage', [AnnouncementController::class, 'create'])->middleware('throttle:12,1,news-write')->block(10, 10)->name('manage.create');
    Route::post('/manage/{id}/readers/exports', [AnnouncementController::class, 'exportReaders'])->whereUuid('id')->middleware('throttle:6,1,news-reader-export')->block(10, 10)->name('manage.readers.export');
    Route::get('/manage/{id}/readers/exports/{export}', [AnnouncementController::class, 'readersExportStatus'])->whereUuid(['id', 'export'])->middleware('throttle:30,1,news-reader-export-status')->name('manage.readers.export.status');
    Route::get('/manage/{id}/readers', [AnnouncementController::class, 'readers'])->whereUuid('id')->middleware('throttle:30,1,news-readers')->name('manage.readers');
    Route::post('/{id}/read-receipt', [AnnouncementController::class, 'recordReadReceipt'])->whereUuid('id')->middleware('throttle:60,1,news-receipt')->block(10, 10)->name('read-receipt');
    Route::get('/manage/{id}/delivery', [AnnouncementController::class, 'delivery'])->whereUuid('id')->middleware('throttle:30,1,news-delivery')->name('manage.delivery');
    Route::get('/manage/{id}', [AnnouncementController::class, 'managementShow'])->whereUuid('id')->middleware('throttle:60,1,news-management')->name('manage.show');
    Route::patch('/manage/{id}', [AnnouncementController::class, 'update'])->whereUuid('id')->middleware('throttle:12,1,news-write')->block(10, 10)->name('manage.update');
    Route::post('/manage/{id}/{action}/review', [AnnouncementController::class, 'review'])->whereUuid('id')->whereIn('action', ['publish', 'archive', 'schedule', 'cancel-schedule'])->middleware('throttle:12,1,news-review')->block(10, 10)->name('manage.review');
    Route::post('/manage/{id}/{action}/commit', [AnnouncementController::class, 'commit'])->whereUuid('id')->whereIn('action', ['publish', 'archive', 'schedule', 'cancel-schedule'])->middleware('throttle:6,1,news-commit')->block(10, 10)->name('manage.commit');
    Route::get('/{id}', [AnnouncementController::class, 'show'])->whereUuid('id')->middleware('throttle:60,1,news-detail')->name('show');
};

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('news')->name('api.v1.news.')->group($news);
Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequireTeamWorkspace::class])->prefix('workspace/{team}/news')->whereUuid('team')->name('api.v1.workspace.news.')->group($news);
Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->prefix('settings/modules/news')->name('api.v1.settings.modules.news.')->group(function (): void {
    Route::get('/', [AnnouncementSettingsController::class, 'show'])->name('show');
    Route::post('/review', [AnnouncementSettingsController::class, 'review'])->middleware('throttle:12,1,news-settings-review')->block(10, 10)->name('review');
    Route::post('/commit', [AnnouncementSettingsController::class, 'commit'])->middleware('throttle:6,1,news-settings-commit')->block(10, 10)->name('commit');
});
