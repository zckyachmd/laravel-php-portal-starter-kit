<?php

use App\Modules\AuthenticationNavigationConsolidation;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(fn () => app(AuthenticationNavigationConsolidation::class)->apply());
    }

    public function down(): void
    {
        throw new RuntimeException('Authentication navigation consolidation and system audit require a reviewed forward-compatible recovery.');
    }
};
