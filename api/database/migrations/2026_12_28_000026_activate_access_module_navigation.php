<?php

use App\Modules\NavigationCatalogActivation;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_navigation_catalog_changes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('actor_kind', 16);
            $table->string('source', 64);
            $table->unsignedBigInteger('previous_version');
            $table->unsignedBigInteger('version')->unique();
            $table->string('teams_mode', 32);
            $table->json('previous_navigation');
            $table->json('navigation');
            $table->timestamp('created_at');
        });
        DB::transaction(fn () => app(NavigationCatalogActivation::class)->apply());
    }

    public function down(): void
    {
        throw new RuntimeException('Navigation catalogue activation and system audit require a reviewed forward-compatible recovery.');
    }
};
