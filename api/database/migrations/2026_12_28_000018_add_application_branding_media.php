<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('portal_application_settings', function (Blueprint $table): void {
            foreach (['logo', 'favicon', 'artwork'] as $kind) {
                $table->uuid($kind.'_revision')->nullable();
                $table->longText($kind.'_image')->nullable();
            }
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Application branding requires a reviewed forward-compatible recovery.');
    }
};
