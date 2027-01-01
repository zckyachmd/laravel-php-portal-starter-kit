<?php

use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Middleware\CollectOperationsTelemetry;
use App\Http\Middleware\RequireInstallationProfile;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    // Stateless liveness.
    Route::get('/health', HealthController::class)->name('api.v1.health');

    // First-party SPA session and CSRF protected endpoints.
    Route::middleware([RequireInstallationProfile::class, 'api.session', CollectOperationsTelemetry::class])->group([
        __DIR__.'/api/v1/auth.php',
        __DIR__.'/api/v1/dashboard.php',
        __DIR__.'/api/v1/realtime.php',
        __DIR__.'/api/v1/account.php',
        __DIR__.'/api/v1/settings.php',
        __DIR__.'/api/v1/modules.php',
        __DIR__.'/api/v1/roles.php',
        __DIR__.'/api/v1/teams.php',
        __DIR__.'/api/v1/users.php',
        __DIR__.'/api/v1/admission.php',
        __DIR__.'/api/v1/workspace.php',
        __DIR__.'/api/v1/operations.php',
        __DIR__.'/api/v1/announcements.php',
        __DIR__.'/api/v1/chat.php',
    ]);
});
