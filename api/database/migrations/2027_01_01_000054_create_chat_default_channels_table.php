<?php

use App\Enums\Installation\TeamsMode;
use App\Services\Installation\SchemaChecks;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::create('chat_default_channels', function (Blueprint $table): void {
            $table->foreignUuid('team_id')->primary()->constrained('teams')->restrictOnDelete();
            $table->uuid('channel_id')->unique();
            $table->uuid('materialized_space_id')->nullable()->unique();
            $table->foreign(['team_id', 'materialized_space_id'], 'chat_default_space_scope_fk')->references(['team_id', 'id'])->on('chat_spaces')->restrictOnDelete();
            $table->timestamp('created_at');
        });

        SchemaChecks::strictCheck('chat_default_channels', 'chat_default_exact_space', '{row}materialized_space_id IS NULL OR {row}materialized_space_id = {row}channel_id');
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('chat_default_channels');
    }
};
