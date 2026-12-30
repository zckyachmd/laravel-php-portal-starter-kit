<?php

use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequirePortalAccess;
use Illuminate\Support\Facades\Route;

Route::middleware([PortalAuthBoundary::class, 'auth:sanctum', RequirePortalAccess::class])
    ->get('/dashboard/summary', [DashboardController::class, 'summary'])
    ->middleware('throttle:30,1,dashboard-summary')->name('api.v1.dashboard.summary');
