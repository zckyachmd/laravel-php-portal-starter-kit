<?php

use App\Http\Controllers\Api\V1\AccessSettingsController;
use App\Http\Controllers\Api\V1\ApplicationSettingsController;
use App\Http\Controllers\Api\V1\AuthenticationSettingsController;
use App\Http\Controllers\Api\V1\OperationsSettingsController;
use App\Http\Controllers\Api\V1\RegistrationDefaultAccessController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::get('/application/brand/{kind}', [ApplicationSettingsController::class, 'brandImage'])->whereIn('kind', ['logo', 'favicon', 'artwork'])->name('api.v1.application.brand');
Route::get('/application', [ApplicationSettingsController::class, 'descriptor'])->name('api.v1.application');

Route::prefix('settings')->name('api.v1.settings.')->middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/operations', [OperationsSettingsController::class, 'show'])->name('operations.show');
    Route::patch('/operations', [OperationsSettingsController::class, 'update'])->middleware('throttle:6,1,operations-settings')->block(10, 10)->name('operations.update');
    Route::get('/application', [ApplicationSettingsController::class, 'show'])->name('application.show');
    Route::patch('/application', [ApplicationSettingsController::class, 'update'])->middleware('throttle:6,1,application-settings')->block(10, 10)->name('application.update');
    Route::get('/authentication', [AuthenticationSettingsController::class, 'show'])->name('authentication.show');
    Route::patch('/authentication', [AuthenticationSettingsController::class, 'update'])->middleware('throttle:6,1,authentication-policy')->block(10, 10)->name('authentication.update');
    Route::get('/access-registration', [AccessSettingsController::class, 'show'])->name('access-registration.show');
    Route::patch('/access-registration', [AccessSettingsController::class, 'update'])->middleware('throttle:6,1,access-settings')->block(10, 10)->name('access-registration.update');
    Route::get('/access-registration/default-access', [RegistrationDefaultAccessController::class, 'show']);
    Route::get('/access-registration/default-access/targets', [RegistrationDefaultAccessController::class, 'targets'])->middleware('throttle:30,1,default-access-targets');
    Route::patch('/access-registration/default-access', [RegistrationDefaultAccessController::class, 'update'])->middleware('throttle:6,1,default-access-policy')->block(10, 10);
});
