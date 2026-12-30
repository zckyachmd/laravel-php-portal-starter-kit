<?php

use App\Services\Settings\RuntimeSettings;
use App\Settings\ApplicationSettings;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $repo = SettingsRepositoryFactory::create();
            // Fresh installs initialize the field during typed-settings bootstrap (migration 34).
            // Existing installs need exactly one nullable setting; never overwrite a value.
            if (! $repo->checkIfPropertyExists('application', 'support_phone')) {
                $repo->createProperty('application', 'support_phone', null);
            }
            app(RuntimeSettings::class)->read(ApplicationSettings::class);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Application support contact history requires coherent reviewed recovery.');
    }
};
