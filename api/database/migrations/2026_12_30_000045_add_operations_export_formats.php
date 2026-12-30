<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('portal_operations_exports', function (Blueprint $table): void {
            $table->string('format', 4)->default('csv');
            $table->string('filename', 96)->nullable();
            $table->text('encrypted_xlsx')->nullable();
        });
        foreach (['portal_operations_export_events', 'user_directory_export_events'] as $table) {
            Schema::table($table, fn (Blueprint $blueprint) => $blueprint->string('format', 4)->default('csv'));
        }
    }

    public function down(): void
    {
        throw new RuntimeException('Export format history requires a reviewed forward-compatible recovery.');
    }
};
