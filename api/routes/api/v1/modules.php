<?php

use App\Enums\Modules\AddonKey;
use App\Http\Controllers\Api\V1\AddonActivationController;
use App\Http\Controllers\Api\V1\ModuleController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])->group(function (): void {
    Route::get('/navigation', [ModuleController::class, 'navigation'])->name('api.v1.navigation');
    Route::get('/modules/addons', [AddonActivationController::class, 'index'])->middleware('throttle:30,1,addon-descriptors')->name('api.v1.modules.addons.index');
    Route::prefix('/modules/addons/{addon}/activation')->whereIn('addon', array_column(AddonKey::cases(), 'value'))->group(function (): void {
        Route::post('/review', [AddonActivationController::class, 'review'])->middleware('throttle:6,1,addon-activation-review')->block(10, 10)->name('api.v1.modules.addons.activation.review');
        Route::post('/commit', [AddonActivationController::class, 'commit'])->middleware('throttle:6,1,addon-activation-commit')->block(10, 10)->name('api.v1.modules.addons.activation.commit');
    });
    Route::get('/modules', [ModuleController::class, 'show'])->name('api.v1.modules.show');
    Route::patch('/modules/navigation', [ModuleController::class, 'update'])->middleware('throttle:12,1,navigation-settings')->block(10, 10)->name('api.v1.modules.navigation.update');
});
